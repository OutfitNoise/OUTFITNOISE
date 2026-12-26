import { z } from "zod";

/** `name` is what is kept, `title` and `detail` are what the person chooses by. */
export type Place = { name: string; title: string; detail: string; latitude: number; longitude: number };

const optional = z.string().nullish();
const feature = z.object({
  geometry: z.object({ coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]) }),
  properties: z.object({
    type: optional, osm_key: optional, osm_value: optional, name: optional, street: optional, housenumber: optional, postcode: optional,
    district: optional, city: optional, county: optional, state: optional, country: optional, countrycode: optional,
  }),
});
type Properties = z.infer<typeof feature>["properties"];
const answer = z.object({ features: z.array(z.unknown()) });

const EUROPE = new Set("AD AL AT AX BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS SE SI SJ SK SM UA VA XK".split(" "));
const MAX_PLACES = 8;
/** Accents and signs aside, so that "strasse" finds "Straße". */
const plain = (text: string) => text.toLowerCase().replaceAll("ß", "ss").normalize("NFD").replace(/\p{M}/gu, "");
const wordsOf = (text: string) => plain(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const digits = (text: string) => text.replace(/[\s-]/g, "").toUpperCase();

/** Five digits alone: in Germany a postcode, but most places in the world that carry the same number are elsewhere. */
export const isGermanPostcode = (query: string) => /^\d{5}$/.test(query.trim());

/** The answer of a Photon server as choices. Houses of shops and offices only count as the address the person typed. */
export function readPlaces(json: unknown, query: string): Place[] {
  const typed = wordsOf(query);
  const onlyPostcode = /^[\d\s-]{4,8}$/.test(query.trim()) ? digits(query) : null;
  const found = answer.parse(json).features.flatMap((entry) => {
    const { data } = feature.safeParse(entry);
    const place = data && toPlace(data.properties, typed, onlyPostcode);
    if (!place) return [];
    const [longitude, latitude] = data.geometry.coordinates;
    // Two decimals are about a kilometre: enough for weather, and the exact home is never stored.
    return [{ ...place, latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 }];
  });
  // A postcode says where in Europe somebody is. The same number on another continent is noise, unless there is nothing else.
  const european = found.some((p) => p.postcode && EUROPE.has(p.country));
  const listed = european ? found.filter((p) => EUROPE.has(p.country)) : found;
  // A postcode that was typed wins over the streets inside it. After the best known place, Europe comes before the rest.
  const rank = (p: (typeof found)[number]) => (p.postcode ? (p.country === "DE" ? 0 : 1) : p === found[0] ? 2 : EUROPE.has(p.country) ? 3 : 4);
  const seen = new Set<string>();
  return [...listed].sort((a, b) => rank(a) - rank(b)).flatMap(({ name, title, detail, latitude, longitude }) => {
    const key = `${title}|${detail}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ name, title, detail, latitude, longitude }];
  }).slice(0, MAX_PLACES);
}

function toPlace(p: Properties, typed: string[], onlyPostcode: string | null) {
  const country = p.countrycode?.toUpperCase() ?? "";
  const town = p.city ?? p.district ?? p.county ?? p.state ?? "";
  const about = (title: string, ...parts: (string | null | undefined)[]) => {
    const shown = new Set([title]);
    return parts.filter((part): part is string => !!part && !shown.has(part) && !!shown.add(part)).join(", ");
  };
  if (p.osm_value === "postcode") {
    const code = p.name ?? p.postcode;
    const asked = code && (onlyPostcode ? digits(code) === onlyPostcode : wordsOf(code).every((word) => typed.includes(word)));
    if (!asked || !town) return null;
    const title = `${code} ${town}`;
    return { name: title, title, detail: about(town, p.district, p.county, p.state, p.country), country, postcode: true };
  }
  if (onlyPostcode) return null;
  if (p.type === "house" || p.type === "street") {
    const street = p.type === "street" ? p.name : p.street;
    // Somebody who types "80331 München" wants the town, not the practices and shops in it.
    if (!street || !town || !wordsOf(street).some((word) => typed.some((t) => t.length > 2 && word.startsWith(t)))) return null;
    if (p.type === "house" && !p.housenumber) return null;
    const title = p.housenumber ? `${street} ${p.housenumber}` : street;
    // The address itself is not kept, only its town.
    return { name: town, title, detail: about(title, [p.postcode, town].filter(Boolean).join(" "), p.state, p.country), country, postcode: false };
  }
  if (!p.name || p.type === "country" || (p.osm_key !== "place" && p.osm_key !== "boundary")) return null;
  return { name: p.name, title: p.name, detail: about(p.name, p.city, p.county, p.state, p.country), country, postcode: false };
}
