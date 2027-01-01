import { describe, expect, it } from "vitest";
import { picturedSchema, recreatedLookSchema } from "@/lib/ai/schemas";
import { itemFacts, type Facts } from "@/lib/domain/recognize";
import { closenessOf, linesOf, type Part } from "@/lib/domain/recreate";
import { garment } from "@/tests/support/wardrobe";

const seen = (name: string, category: string, more: object = {}) => picturedSchema.parse({ name, category, layer: null, subcategory: null, color: null, pattern: null, ...more });
const grey = { name: "grau", hex: "#808080" };
const own = (id: string, category: Parameters<typeof garment>[1], more: object = {}): [string, Facts] =>
  [id, itemFacts({ ...garment(id, category), secondaryColors: [], printColors: [], brand: null, lettering: null, ...more })];
const part = (garmentNumber: number | null, itemId: string, match: Part["match"] = "close", note = ""): Part => ({ garment: garmentNumber, itemId, match, note });
const verdicts = (...args: Parameters<typeof linesOf>) => linesOf(...args).map(({ name, verdict, itemId }) => [name, verdict, itemId]);

describe("piece by piece", () => {
  const blazer = seen("Graues Sakko", "outerwear", { subcategory: "Sakko", color: grey });
  it("keeps a match only when kind and colour of the own piece agree", () => {
    const closet = new Map([own("grey", "outerwear", { subcategory: "Sakko", colorHex: "#7d7d7d" }), own("red", "outerwear", { subcategory: "Sakko", colorHex: "#c01818" }), own("bare", "outerwear", { subcategory: null, colorHex: null, colorName: null, pattern: null, length: null })]);
    expect(verdicts([blazer], [part(1, "grey")], closet)).toEqual([["Graues Sakko", "close", "grey"]]);
    expect(verdicts([blazer], [part(1, "red")], closet)).toEqual([["Graues Sakko", "similar", "red"]]);
    // Nobody has described this one, so nothing proves the match.
    expect(verdicts([blazer], [part(1, "bare")], closet)).toEqual([["Graues Sakko", "similar", "bare"]]);
    expect(verdicts([blazer], [part(1, "grey", "similar")], closet)).toEqual([["Graues Sakko", "similar", "grey"]]);
  });
  it("names what is missing and what was added", () => {
    const closet = new Map([own("grey", "outerwear", { subcategory: "Sakko", colorHex: "#808080" }), own("shoes", "shoes")]);
    expect(verdicts([blazer, seen("Loafer", "shoes")], [part(1, "grey"), part(null, "shoes")], closet)).toEqual([["Graues Sakko", "close", "grey"], ["Loafer", "missing", null], [null, "added", "shoes"]]);
  });
  it("accepts no piece for a garment whose part it cannot play, and no second piece for the same garment", () => {
    const closet = new Map([own("shoes", "shoes"), own("knit", "top", { layer: "mid" }), own("shirt", "top"), own("dress", "dress")]);
    const jacket = seen("Jacke", "outerwear"), skirt = seen("Rock", "skirt");
    expect(verdicts([jacket], [part(1, "shoes")], closet)).toEqual([["Jacke", "missing", null], [null, "added", "shoes"]]);
    expect(verdicts([jacket], [part(1, "knit"), part(1, "shirt")], closet)).toEqual([["Jacke", "similar", "knit"], [null, "added", "shirt"]]);
    expect(verdicts([skirt], [part(1, "dress")], closet)).toEqual([["Rock", "similar", "dress"]]);
    expect(verdicts([jacket], [part(7, "knit"), part(0.5, "shirt")], closet)).toEqual([["Jacke", "missing", null], [null, "added", "knit"], [null, "added", "shirt"]]);
  });
});

describe("how near the whole look is", () => {
  const lines = (verdicts: string, category: Facts["category"] = "top") => [...verdicts].map((v) => ({ name: "x", category, itemId: null, note: null, verdict: ({ c: "close", s: "similar", m: "missing", a: "added" } as const)[v]! }));
  it.each([["ccc", "near"], ["ccss", "near"], ["csss", "direction"], ["sss", "direction"], ["cccm", "direction"], ["cssm", "direction"], ["sssm", "idea"], ["cm", "direction"], ["mm", "idea"], ["cca", "near"], ["aaa", "idea"]])("%s is %s", (verdicts, closeness) => {
    expect(closenessOf(lines(verdicts))).toBe(closeness);
  });
  it("counts accessories only when there is nothing else", () => {
    expect(closenessOf([...lines("cc"), ...lines("mmm", "accessory")])).toBe("near");
    expect(closenessOf(lines("m", "accessory"))).toBe("idea");
    expect(closenessOf(lines("c", "accessory"))).toBe("near");
  });
});

it("reads an answer with gaps: an unknown colour, a missing piece and the same piece twice", () => {
  expect(seen("Hut", "accessory", { color: { name: "blau", hex: "irgendwas" }, subcategory: "unbekannt" }).facts).toMatchObject({ colorHex: null, colorName: null, subcategory: null });
  const look = recreatedLookSchema.parse({ parts: [{ garment: 1, itemId: "a", match: "genau" }, { garment: 2, itemId: null }, { garment: 3, itemId: "a" }], title: "T", reason: "R" });
  expect(look.parts).toEqual([{ garment: 1, itemId: "a", match: "similar", note: "" }]);
});
