import { describe, expect, it } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { planDay } from "@/lib/domain/day";
import { differenceNote, explainLook } from "@/lib/domain/explain";
import { PairBook } from "@/lib/domain/rules";
import { lookKey, slotOf, type Garment, type Look, type PairFact } from "@/lib/domain/types";
import { dayWeather, weatherLine, type DayWeather, type HourWeather } from "@/lib/domain/weather";
import { clientDay, garment, RAINY_MORNING } from "../support/wardrobe";

const t = translatorFor("de");
const COLD_DAY: DayWeather = RAINY_MORNING.map((p) => ({ ...p, feels: 5, temperature: 5, rain: false }));
const dry = planDay({ occasion: "client", commute: "bike", weather: COLD_DAY });

const shirt = garment("shirt", "top", { name: "", subcategory: "Hemd" });
const sweater = garment("sweater", "top", { name: "", subcategory: "Pullover", layer: "mid" });
const coat = garment("coat", "outerwear", { name: "", subcategory: "Mantel" });
const trousers = garment("trousers", "pants");
const boots = garment("boots", "shoes");

function explain(garments: Garment[], { needs = clientDay, pairs = [] as PairFact[], worn = 0 } = {}) {
  const look: Look = garments.map((g) => ({ slot: slotOf(g), itemId: g.id }));
  return explainLook(t, {
    look, needs, pairs: new PairBook(pairs), favoriteColors: [],
    garments: new Map(garments.map((g) => [g.id, g])),
    wornCombos: new Map(worn ? [[lookKey(look), worn]] : []),
  });
}
const texts = (notes: ReturnType<typeof explain>) => notes.reasons.map((r) => r.text).join("\n");

describe("the reasons for a look claim only what the data says", () => {
  it("names rain protection with its source and says when nobody knows it", () => {
    const notes = explain([
      shirt, trousers,
      { ...coat, waterproof: true, provenance: { waterproof: "recognized" } },
      boots,
    ]);
    expect(notes.reasons).toContainEqual({ text: "Mantel: wasserfest.", basis: "auf dem Foto erkannt" });
    expect(notes.reasons).toContainEqual({ text: "boots: Regenschutz unbekannt.", basis: "keine Angabe" });
    expect(texts(explain([shirt, trousers, { ...coat, waterproof: false }, boots]))).toContain("Mantel: nicht wasserfest.");
    expect(texts(explain([shirt, trousers, coat, boots], { needs: dry }))).not.toMatch(/wasserfest|Regenschutz/);
  });

  it("lets the jacket come off only when the day gets dry and mild", () => {
    const mild = explain([shirt, trousers, coat, boots]);
    expect(mild.outerOff).toEqual(["midday"]);
    expect(mild.hint).toBe("Morgens den Mantel überziehen, mittags reicht das Hemd.");
    const cold = explain([shirt, trousers, coat, boots], { needs: dry });
    expect(cold.outerOff).toEqual([]);
    expect(cold.hint).toBe("Morgens sind es 5°, mittags 5°. Lass den Mantel an.");
    const wet = planDay({ occasion: "client", commute: "bike", weather: RAINY_MORNING.map((p) => ({ ...p, rain: true })) });
    const rainy = explain([shirt, trousers, coat, boots], { needs: wet });
    expect(rainy.outerOff).toEqual([]);
    expect(rainy.hint).toBe("Morgens regnet es, mittags 19°. Lass den Mantel an.");
    expect(explain([shirt, trousers, boots]).hint).toBe("Heute kann es regnen. Dieser Look hat keine Jacke.");
  });

  it("asks about the fit over a thick layer until the person has confirmed it", () => {
    const open = explain([shirt, sweater, trousers, coat, boots]);
    expect(open.fitQuestion).toMatchObject({ innerId: "sweater", outerId: "coat" });
    const confirmed = explain([shirt, sweater, trousers, coat, boots], {
      pairs: [{ itemA: "sweater", itemB: "coat", relation: "fits_over" }],
    });
    expect(confirmed.fitQuestion).toBeNull();
    expect(confirmed.reasons[0]).toEqual({ text: "Mantel passt über Pullover.", basis: "von dir bestätigt" });
  });

  it("speaks of a shared colour only for two close, real colours", () => {
    const green = { colorName: "green", colorHex: "#2f7a3d" };
    const other = (extra: Partial<Garment>) => texts(explain([{ ...shirt, ...green }, { ...trousers, ...extra }, boots]));
    expect(other({ colorName: "dark_green", colorHex: "#1f5a2b" })).toContain("greifen dieselbe Farbe auf");
    expect(other({ colorName: "red", colorHex: "#c02020" })).not.toContain("dieselbe Farbe");
    expect(other({ colorName: "grey", colorHex: "#808080" })).not.toContain("dieselbe Farbe");
  });

  it("mentions formality only when it is known for the whole look", () => {
    const formal = [shirt, trousers, boots].map((g) => ({ ...g, formality: Math.round(dry.formality) }));
    expect(texts(explain(formal, { needs: dry }))).toContain("Passt in der Förmlichkeit zu");
    expect(texts(explain([formal[0], formal[1], boots], { needs: dry }))).not.toContain("Förmlichkeit");
  });

  it("counts how often the look was worn", () => {
    expect(texts(explain([shirt, trousers, boots]))).toContain("steht noch nicht in deinem Trageverlauf");
    expect(texts(explain([shirt, trousers, boots], { worn: 1 }))).toContain("So schon einmal getragen.");
    expect(texts(explain([shirt, trousers, boots], { worn: 3 }))).toContain("So schon 3-mal getragen.");
  });
});

it("shows the most useful difference in the swap tray and none that is unknown", () => {
  const current = garment("current", "top", { warmth: 2, formality: 2, colorName: "blue" });
  const note = (extra: Partial<Garment>, needs = dry) => differenceNote(t, { ...current, id: "option", ...extra }, current, needs);
  expect(note({ waterproof: true, warmth: 5 }, clientDay)).toBe("Wasserfest");
  expect(note({ waterproof: false }, clientDay)).toBe("Nicht wasserfest");
  expect(note({ waterproof: true })).toBeNull();
  expect(note({ warmth: 4 })).toBe("Wärmer");
  expect(note({ warmth: 0 })).toBe("Leichter");
  expect(note({ formality: 4 })).toBe("Förmlicher");
  expect(note({ formality: 0 })).toBe("Lässiger");
  expect(note({ warmth: null, formality: null, colorName: "green" })).toBe("Grün");
  expect(note({ pattern: "striped" })).toBe("gestreift");
});

describe("the forecast for a day", () => {
  const hour = (time: number, extra: Partial<HourWeather> = {}): HourWeather => ({
    time: `2026-03-10T${String(time).padStart(2, "0")}:00`,
    temperature: time, apparent: time - 2, precipitation: 0, precipitationProbability: 0, wind: 5, ...extra,
  });
  const all = Array.from({ length: 24 }, (_, h) => hour(h));
  const forecast = (hours: HourWeather[]) => ({ timezone: "Europe/Berlin", hours });

  it("takes the cold end of morning and evening and the warmest hour at midday", () => {
    expect(dayWeather(forecast(all), "2026-03-10")!.map((p) => [p.temperature, p.feels])).toEqual([[6, 4], [16, 14], [17, 15]]);
  });
  it("does not guess when a part of the day or the whole day is missing", () => {
    expect(dayWeather(forecast(all.filter((h) => +h.time.slice(11, 13) < 17)), "2026-03-10")).toBeNull();
    expect(dayWeather(forecast(all), "2026-03-11")).toBeNull();
  });
  it("calls it rain for real rain or likely rain, not for a chance without water", () => {
    const line = (extra: Partial<HourWeather>, at = 8) =>
      weatherLine(t, dayWeather(forecast(all.map((h, i) => (i === at ? hour(i, extra) : h))), "2026-03-10")!);
    expect(line({ precipitation: 0.2 })).toBe("6° und Regen · mittags 16°");
    expect(line({ precipitation: 0.1, precipitationProbability: 50 })).toContain("und Regen");
    expect(line({ precipitation: 0, precipitationProbability: 90 })).toBe("6° · mittags 16°");
    expect(line({ precipitation: 1 }, 18)).toBe("6° · mittags 16°, später Regen");
    expect(line({ wind: 40 })).toContain("und Wind");
  });
});
