import { describe, expect, it } from "vitest";
import { mergeAnalysis } from "@/lib/ai/merge-analysis";
import { itemAnalysisSchema, ratingResultSchema, rerankResultSchema } from "@/lib/ai/schemas";
import { acceptLooks, keepOwnItems } from "@/lib/ai/tasks";
import { checkLook } from "@/lib/domain/rules";
import { MOCK_ANALYSIS } from "@/tests/support/mock-provider";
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
    expect(result.color.value).toEqual({ name: "dunkelgrün", hex: "#1f4d3a" });
    expect(result.secondaryColors.value).toEqual([{ name: "weiß", hex: "#ffffff" }]);
    expect(result.seasons.value).toEqual(["herbst", "winter"]);
    expect(result.styleTags.value).toEqual(["klassisch", "ruhig"]);
    expect(result.detail.value).toHaveLength(80);
  });

  it("never lets a photo prove fabric or rain protection", () => {
    const result = analysis({ waterproof: { value: true, certainty: "recognized" } });
    expect(result.material).toEqual({ value: "Wolle", certainty: "estimated" });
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

describe("ratingResultSchema", () => {
  const criterion = { score: 7, note: "gut" };
  const rating = {
    overall: 7,
    criteria: { fit: criterion, color: criterion, occasion: criterion, coherence: criterion },
    strengths: ["a", " ", "b"],
    changes: [
      { text: "eigene Jacke", outItemId: "coat", inItemId: "jacket" },
      { text: "erfundene Jacke", outItemId: "coat", inItemId: "ghost" },
      { text: "unbekannter Mantel", outItemId: "ghost", inItemId: "jacket" },
      { text: "Ärmel krempeln", outItemId: "", inItemId: null },
      { text: "gegen sich selbst", outItemId: "coat", inItemId: "coat" },
    ],
  };

  it("accepts an empty list of changes and criteria that cannot be judged", () => {
    const blind = { score: null, note: "Nicht im Bild" };
    const result = ratingResultSchema.parse({ ...rating, changes: [], criteria: { fit: blind, color: blind, occasion: blind, coherence: blind } });
    expect(result).toMatchObject({ overall: null, changes: [], strengths: ["a", "b"] });
  });

  it.each([0, 11, "7"])("rejects the score %s", (score) => {
    const criteria = { ...rating.criteria, fit: { score, note: "" } };
    expect(ratingResultSchema.safeParse({ ...rating, criteria }).success).toBe(false);
  });

  it("keeps only swaps towards own garments", () => {
    const kept = keepOwnItems(ratingResultSchema.parse(rating), new Set(["coat", "jacket"]));
    expect(kept.changes).toEqual([
      { text: "eigene Jacke", outItemId: "coat", inItemId: "jacket" },
      { text: "unbekannter Mantel", outItemId: null, inItemId: "jacket" },
      { text: "Ärmel krempeln", outItemId: null, inItemId: null },
    ]);
  });
});

describe("acceptLooks", () => {
  const garments = [
    garment("A", "top"), garment("B", "top"), garment("H", "pants"), garment("X", "shoes"), garment("Y", "shoes"),
    garment("L", "shoes", { availability: "lent" }),
  ];
  const context = {
    garments: new Map(garments.map((g) => [g.id, g])),
    restrictions: { neverTerms: [], excludedToday: new Set<string>(), pairs: [] },
  };
  const accept = (...looks: string[][]) =>
    acceptLooks(
      rerankResultSchema.parse({ looks: looks.map((itemIds) => ({ itemIds, title: "t", reason: "r" })) }),
      garments,
      (look) => checkLook(look, context),
    ).map(({ look }) => look.map((worn) => worn.itemId).join(""));

  it("discards invented, unavailable, incomplete, doubled and too similar looks", () => {
    expect(accept(["A", "H", "ghost"], ["A", "H", "L"], ["A", "H", "X"])).toEqual(["AHX"]);
    expect(accept(["A", "H"], ["A", "B", "H", "X"], ["A", "A", "H", "X"])).toEqual([]);
    expect(accept(["A", "H", "X"], ["A", "H", "Y"], ["B", "H", "Y"])).toEqual(["AHX", "BHY"]);
  });
});

describe("mergeAnalysis", () => {
  it("fills gaps, leaves confirmed values and never erases with unknown", () => {
    const columns = mergeAnalysis(
      { category: "top", provenance: { color: "confirmed", pattern: "estimated", waterproof: "recognized" } },
      analysis(),
    );
    expect(columns).toMatchObject({ material: "Wolle", pattern: "uni", layer: "mid", warmth: 4 });
    expect(columns).not.toHaveProperty("colorName");
    expect(columns).not.toHaveProperty("waterproof");
    expect(columns).not.toHaveProperty("category");
    expect(columns.provenance).toMatchObject({ color: "confirmed", pattern: "recognized", material: "estimated", waterproof: "recognized" });
  });

  it("ignores the layer when the person filed the item elsewhere", () => {
    expect(mergeAnalysis({ category: "outerwear", provenance: {} }, analysis())).not.toHaveProperty("layer");
  });
});
