import { Parser } from "htmlparser2";

/** What a shop page says about its product. Null means: the page does not say. */
export type ShopProduct = { name: string | null; brand: string | null; material: string | null; priceCents: number | null; imageUrl: string | null };
/** `previewUrl` is the picture for messengers: usually larger than a thumbnail in the structured data. */
export type ShopPage = ShopProduct & { previewUrl: string | null };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);

/** Plain text: many shops leave tags and entities such as &amp; inside their structured data. */
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  let plain = "";
  new Parser({ ontext: (part) => (plain += part) }).end(value.slice(0, 2_000));
  return plain.replace(/\s+/g, " ").trim().slice(0, max).trim() || null;
}

/** "49.95", "49,95 €", "1.299,00" or 49.95. The last separator is the decimal one when one or two digits follow it. */
export function toCents(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const digits = String(value).replace(/[^\d.,]/g, "");
  const [, whole, part = ""] = /^([\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(digits) ?? [];
  if (!whole || !/\d/.test(whole)) return null;
  const cents = Number(whole.replace(/[.,]/g, "")) * 100 + Number(part.padEnd(2, "0"));
  return cents > 0 && cents <= 100_000_00 ? cents : null;
}

const hasType = (node: Json, ...types: string[]) => listOf(node["@type"]).some((t) => typeof t === "string" && types.includes(t.split(/[/#:]/).at(-1)!));

/** The first product in document order is the one the page is about. */
function findProduct(value: unknown, depth = 0): Json | null {
  if (depth > 6) return null;
  for (const entry of listOf(value)) {
    if (!isObject(entry)) continue;
    if (hasType(entry, "Product", "ProductGroup")) return entry;
    for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) {
      const found = findProduct(entry[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

const imageOf = (value: unknown): string | null => {
  for (const entry of listOf(value)) {
    const url = isObject(entry) ? (entry.contentUrl ?? entry.url) : entry;
    if (typeof url === "string" && url.trim()) return url.trim();
  }
  return null;
};
function priceOf(offers: unknown): number | null {
  for (const offer of listOf(offers).filter(isObject)) {
    const spec = listOf(offer.priceSpecification).find(isObject);
    const currency = offer.priceCurrency ?? spec?.priceCurrency;
    const cents = currency === "EUR" ? toCents(offer.price ?? offer.lowPrice ?? spec?.price) : null;
    if (cents !== null) return cents;
  }
  return null;
}

function readProduct(node: Json): ShopProduct {
  const own = {
    name: text(node.name, 80),
    brand: listOf(node.brand).map((b) => text(isObject(b) ? b.name : b, 60)).find(Boolean) ?? null,
    material: listOf(node.material).map((m) => text(isObject(m) ? m.name : m, 60)).find(Boolean) ?? null,
    priceCents: priceOf(node.offers),
    imageUrl: imageOf(node.image),
  };
  const variant = listOf(node.hasVariant).find(isObject);
  return variant ? fill(own, readProduct({ ...variant, hasVariant: undefined })) : own;
}
const fill = (first: ShopProduct, second: ShopProduct): ShopProduct => ({
  name: first.name ?? second.name, brand: first.brand ?? second.brand, material: first.material ?? second.material,
  priceCents: first.priceCents ?? second.priceCents, imageUrl: first.imageUrl ?? second.imageUrl,
});

/**
 * Structured data first, then the preview tags every messenger uses. Null when the page does not call itself a product:
 * a dead link often ends on a category page, whose preview picture is the logo of the shop.
 */
export function readShopPage(html: string, pageUrl: string): ShopPage | null {
  const scripts: string[] = [];
  const meta = new Map<string, string>();
  let inData = false;
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name === "script" && attributes.type?.trim().toLowerCase() === "application/ld+json") {
        inData = true;
        scripts.push("");
      } else if (name === "meta") {
        const key = (attributes.property ?? attributes.name)?.toLowerCase();
        if (key && attributes.content && !meta.has(key)) meta.set(key, attributes.content);
      }
    },
    ontext(part) {
      if (inData) scripts[scripts.length - 1] += part;
    },
    onclosetag(name) {
      if (name === "script") inData = false;
    },
  });
  parser.end(html);

  let product: Json | null = null;
  for (const script of scripts) {
    try {
      product ??= findProduct(JSON.parse(script));
    } catch {
      // Broken data on a foreign page is the same as none.
    }
  }
  const isProduct = product || /^(og:)?product/.test(meta.get("og:type") ?? "") || meta.has("product:price:amount") || meta.has("og:price:amount");
  if (!isProduct) return null;
  const currency = meta.get("product:price:currency") ?? meta.get("og:price:currency");
  const tags: ShopProduct = {
    name: text(meta.get("og:title"), 80),
    brand: text(meta.get("product:brand") ?? meta.get("og:brand"), 60),
    material: text(meta.get("product:material"), 60),
    priceCents: currency === "EUR" ? toCents(meta.get("product:price:amount") ?? meta.get("og:price:amount")) : null,
    imageUrl: meta.get("og:image:secure_url") ?? meta.get("og:image") ?? null,
  };
  const found = product ? fill(readProduct(product), tags) : tags;
  const secure = (address: string | null) => {
    const url = address ? URL.parse(address, pageUrl) : null;
    if (url?.protocol === "http:") url.protocol = "https:";
    return url?.protocol === "https:" ? url.href : null;
  };
  return { ...found, imageUrl: secure(found.imageUrl), previewUrl: secure(tags.imageUrl) };
}
