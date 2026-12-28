import { describe, expect, it } from "vitest";
import { mergeAnalysis } from "@/lib/ai/merge-analysis";
import { itemAnalysisSchema, MAX_SCANNED, outfitScanSchema, ratingAnswerSchema, looksAnswerSchema, toCrop } from "@/lib/ai/schemas";
import { chooseLooks } from "@/lib/ai/tasks";
import { checkedRating, CRITERIA } from "@/lib/domain/rating";
import type { Match } from "@/lib/domain/recognize";
import { checkLook } from "@/lib/domain/rules";
import { MOCK_ANALYSIS, MOCK_SCAN } from "@/tests/support/mock-provider";
import { garment } from "@/tests/support/wardrobe";

const UNKNOWN = { value: null, certainty: "unknown" };
const analysis = (change: Record<string, unknown> = {}) => itemAnalysisSchema.parse({ ...MOCK_ANALYSIS, ...change });

describe("itemAnalysisSchema", () => {
  it("cleans harmless noise", () => {
    const result = analysis({
      subcategory: { value: "  Strick\n pullover ", certainty: "recognized" },
      color: { value: { name: " Dunkelgrün", hex: "1F4D3A" }, certainty: "recognized" },
      secondaryColors: { value: [{ name: "Weiß", hex: "#FFF" }], certainty: "recognized" },
      seasons: { value: ["Winter", "Übergang", "herbst", "winter"], certainty: "estimated" },
      styleTags: { value: ["Klassisch", "klassisch", "", "ruhig"], certainty: "estimated" },
      detail: { value: "x".repeat(500), certainty: "recognized" },
    });
    expect(result.subcategory.value).toBe("Strick pullover");
    expect(result.color.value).toEqual({ name: "dark_green", hex: "#1f4d3a" });
    expect(result.secondaryColors.value).toEqual([{ name: "white", hex: "#ffffff" }]);
    expect(result.seasons.value).toEqual(["autumn", "winter"]);
    expect(result.styleTags.value).toEqual(["klassisch", "ruhig"]);
    expect(result.detail.value).toHaveLength(80);
  });

  it("never lets a photo prove fabric or rain protection", () => {
    const result = analysis({ waterproof: { value: true, certainty: "recognized" } });
    expect(result.material).toEqual({ value: "wool", certainty: "estimated" });
    expect(result.waterproof).toEqual({ value: true, certainty: "estimated" });
  });

  it("ties unknown to null in both directions", () => {
    const result = analysis({
      material: { value: "Seide", certainty: "unknown" },
      pattern: { value: null, certainty: "recognized" },
      subcategory: { value: "unbekannt", certainty: "estimated" },
      seasons: { value: [], certainty: "recognized" },
      length: undefined,
    });
    for (const key of ["material", "pattern", "subcategory", "seasons", "length"] as const) expect(result[key]).toEqual(UNKNOWN);
    expect(result.secondaryColors).toEqual({ value: [], certainty: "recognized" });
  });

  it("drops a layer for anything but tops", () => {
    expect(analysis({ category: { value: "shoes", certainty: "recognized" } }).layer).toEqual(UNKNOWN);
  });

  it.each([
    ["an unrelated object", {}],
    ["an unknown category", { ...MOCK_ANALYSIS, category: { value: "hat", certainty: "recognized" } }],
    ["warmth out of range", { ...MOCK_ANALYSIS, warmth: { value: 9, certainty: "estimated" } }],
    ["a colour that is no hex value", { ...MOCK_ANALYSIS, color: { value: { name: "grün", hex: "green" }, certainty: "recognized" } }],
    ["an invented certainty", { ...MOCK_ANALYSIS, pattern: { value: "uni", certainty: "confirmed" } }],
    ["plain text", "Ein grüner Pullover"],
  ])("rejects %s", (_, value) => {
    expect(itemAnalysisSchema.safeParse(value).success).toBe(false);
  });
});

describe("ratingAnswerSchema and checkedRating", () => {
  const criterion = { score: 7, note: "gut" };
  const blind = { score: null, note: "Nicht im Bild" };
  const all = (c: object) => Object.fromEntries(CRITERIA.map((id) => [id, c]));
  const change = (text: string, kind: string, inItemId: string | null = null, outGarment: number | null = null) => ({ text, kind, inItemId, outGarment });
  const rating = {
    overall: 7, summary: "Ruhig.", criteria: all(criterion), strengths: ["a", " ", "b"], garments: MOCK_SCAN.garments,
    changes: [
      change("eigene Jacke", "swap", "jacket", 1), change("erfundene Jacke", "swap", "ghost"), change("Tausch ohne Ziel", "swap"),
      change("Ärmel krempeln", "styling", "", 99), change("Kette dazu", "accessory", "chain"), change("gegen sich selbst", "swap", "coat", 1),
    ],
    alternative: { itemIds: ["jacket", "chain"], reason: "Abwechslung" }, shopping: "Ein Gürtel.",
  };
  const matches = MOCK_SCAN.garments.map((_, i): Match => (i ? { status: "new_item", itemId: null, candidateIds: [] } : { status: "matched", itemId: "coat", candidateIds: ["coat"] }));
  const check = (rules: object = {}, answer: object = {}) =>
    checkedRating(ratingAnswerSchema.parse({ ...rating, ...answer }), { free: new Set(["jacket", "coat", "chain"]), wearable: () => true, matches, omit: [], shopping: true, ...rules });

  it("accepts an empty list of changes and criteria that cannot be judged", () => {
    expect(ratingAnswerSchema.parse({ ...rating, changes: [], criteria: all(blind) })).toMatchObject({ overall: null, changes: [], strengths: ["a", "b"] });
  });
  it.each([0, 11, "7"])("rejects the score %s", (score) => {
    expect(ratingAnswerSchema.safeParse({ ...rating, criteria: { ...rating.criteria, fit: { score, note: "" } } }).success).toBe(false);
  });
  it("keeps the rating when the list of garments is broken", () => {
    expect(ratingAnswerSchema.parse({ ...rating, garments: [{ category: "Hut" }] })).toMatchObject({ overall: 7, garments: [] });
  });
  it("keeps only swaps towards own, free garments and knows what they replace", () => {
    expect(check().changes.map((c) => [c.text, c.outItemId, c.inItemId])).toEqual([["eigene Jacke", "coat", "jacket"], ["Ärmel krempeln", null, null], ["Kette dazu", null, "chain"]]);
  });
  it("drops another look that is invented or cannot be worn", () => {
    expect(check().alternative?.itemIds).toEqual(["jacket", "chain"]);
    expect(check({ wearable: () => false }).alternative).toBeNull();
    expect(check({ free: new Set(["jacket"]) }).alternative).toBeNull();
  });
  it("leaves out what the person does not want, whatever the model says", () => {
    expect(check({ shopping: false }).shopping).toBeNull();
    const quiet = check({ omit: ["accessories", "alternative"] });
    expect(quiet.changes.map((c) => c.kind)).toEqual(["swap", "styling"]);
    expect([quiet.alternative, quiet.criteria.accessories]).toEqual([null, undefined]);
    expect(check({ omit: ["improvements"] })).toMatchObject({ changes: [], shopping: null });
  });
});

describe("chooseLooks", () => {
  const garments = [
    garment("A", "top"), garment("B", "top"), garment("H", "pants"), garment("X", "shoes"), garment("Y", "shoes"),
    garment("L", "shoes", { availability: "lent" }),
  ];
  const context = {
    garments: new Map(garments.map((g) => [g.id, g])),
    restrictions: { neverTerms: [], excludedToday: new Set<string>(), pairs: [] },
  };
  const accept = (...looks: string[][]) => {
    const choice = chooseLooks({ options: garments }, { check: (look) => checkLook(look, context), known: new Set() });
    looksAnswerSchema.parse({ looks: looks.map((itemIds) => ({ itemIds, title: "t", reason: "r" })) }).looks.forEach(choice.consider);
    return choice.result().map(({ look }) => look.map((worn) => worn.itemId).join(""));
  };

  it("discards invented, unavailable, incomplete, doubled and too similar looks", () => {
    expect(accept(["A", "H", "ghost"], ["A", "H", "L"], ["A", "H", "X"])).toEqual(["AHX"]);
    expect(accept(["A", "H"], ["A", "B", "H", "X"], ["A", "A", "H", "X"])).toEqual([]);
    expect(accept(["A", "H", "X"], ["A", "H", "Y"], ["B", "H", "Y"])).toEqual(["AHX", "BHY"]);
  });
});

describe("mergeAnalysis", () => {
  it("fills gaps, leaves confirmed values and never erases with unknown", () => {
    const columns = mergeAnalysis(
      { category: "top", brand: null, provenance: { color: "confirmed", pattern: "estimated", waterproof: "recognized" } },
      analysis(),
    );
    expect(columns).toMatchObject({ material: "wool", pattern: "plain", layer: "mid", warmth: 4 });
    expect(columns).not.toHaveProperty("colorName");
    expect(columns).not.toHaveProperty("waterproof");
    expect(columns).not.toHaveProperty("category");
    expect(columns.provenance).toMatchObject({ color: "confirmed", pattern: "recognized", material: "estimated", waterproof: "recognized" });
  });

  it("ignores the layer when the person filed the item elsewhere", () => {
    expect(mergeAnalysis({ category: "outerwear", brand: null, provenance: {} }, analysis())).not.toHaveProperty("layer");
  });

  it("takes text and brand only when they were read, and never replaces a brand", () => {
    const read = itemAnalysisSchema.parse({ ...MOCK_ANALYSIS, lettering: { value: "PALEFACE SWISS", certainty: "recognized" }, brand: { value: "Laufgut", certainty: "recognized" } });
    expect(mergeAnalysis({ category: "top", brand: null, provenance: {} }, read)).toMatchObject({ lettering: "PALEFACE SWISS", brand: "Laufgut" });
    expect(mergeAnalysis({ category: "top", brand: "Eigene", provenance: { lettering: "confirmed" } }, read)).not.toHaveProperty("brand");
    const guessed = itemAnalysisSchema.parse({ ...MOCK_ANALYSIS, lettering: { value: "PALE…", certainty: "estimated" }, brand: { value: "Vermutlich", certainty: "estimated" } });
    expect([guessed.lettering, guessed.brand]).toEqual([UNKNOWN, UNKNOWN]);
  });
});

describe("outfitScanSchema", () => {
  it("keeps a brand only when it was read, and a layer only for tops", () => {
    const { garments } = outfitScanSchema.parse(MOCK_SCAN);
    expect(garments.map((g) => g.brand.value)).toEqual([null, null, "Laufgut"]);
    expect(garments[0].layer.value).toBe("mid");
    expect(outfitScanSchema.parse({ garments: [{ ...MOCK_SCAN.garments[1], layer: { value: "base", certainty: "recognized" } }] }).garments[0].layer).toEqual(UNKNOWN);
  });

  it("accepts an answer without places and limits the number of garments", () => {
    const { garments } = outfitScanSchema.parse({ garments: Array.from({ length: 30 }, () => ({ category: { value: "shoes", certainty: "recognized" } })) });
    expect(garments).toHaveLength(MAX_SCANNED);
    expect(garments[0].crop).toBeNull();
  });
});

describe("toCrop", () => {
  const inside = (c: ReturnType<typeof toCrop>) => c && c.x >= 0 && c.y >= 0 && c.x + c.width <= 1 + 1e-9 && c.y + c.height <= 1 + 1e-9;
  it("reads thousandths and fractions alike", () => {
    const crop = toCrop({ left: 200, top: 100, right: 800, bottom: 400 });
    const same = toCrop({ left: 0.2, top: 0.1, right: 0.8, bottom: 0.4 });
    for (const c of [crop!, same!]) expect([c.x, c.y, c.width, c.height].map((n) => Math.round(n * 100))).toEqual([18, 8, 64, 34]);
  });
  it("widens slivers and stays inside the photo", () => {
    for (const box of [{ left: 0, top: 0, right: 1000, bottom: 1000 }, { left: 990, top: 985, right: 1000, bottom: 1000 }, { left: 0, top: 0, right: 5, bottom: 5 }]) {
      const crop = toCrop(box);
      expect(inside(crop)).toBe(true);
      expect(Math.min(crop!.width, crop!.height)).toBeGreaterThanOrEqual(0.1);
    }
  });
  it("gives up on pixels, swapped and negative edges", () => {
    for (const box of [{ left: 10, top: 10, right: 1400, bottom: 900 }, { left: 500, top: 10, right: 100, bottom: 900 }, { left: -5, top: 10, right: 100, bottom: 900 }]) expect(toCrop(box)).toBeNull();
  });
});
