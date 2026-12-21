import { describe, expect, it } from "vitest";
import { likeness, POSSIBLE, recognize, SURE, type Facts, type Sighting } from "@/lib/domain/recognize";

const facts = (change: Partial<Facts> = {}): Facts => ({
  category: "top", subcategory: "Hoodie", colorName: "grau", colorHex: "#8a8a8a", secondary: [], pattern: "uni", brand: null, length: "regular", layer: "mid", ...change,
});
const own = (id: string, change: Partial<Facts> = {}) => ({ id, facts: facts(change) });
const same = (itemId: string, change: Partial<Facts> = {}): Sighting => ({ itemId, verdict: "same", facts: facts(change) });
const one = (found: Facts | null, wardrobe: ReturnType<typeof own>[], seen: Sighting[] = []) => recognize([found], wardrobe, seen)[0];

describe("likeness", () => {
  it("is sure about the same garment in slightly different light", () => {
    expect(likeness(facts(), facts({ colorHex: "#939190" }))).toBeGreaterThanOrEqual(SURE);
  });
  it.each<[string, Partial<Facts>]>([
    ["another colour of the same model", { colorHex: "#b5302c" }],
    ["another brand", { brand: "Anders" }],
    ["another category", { category: "pants" }],
  ])("rules out %s", (_, change) => {
    expect(likeness(facts({ brand: "Eins" }), facts({ brand: "Eins", ...change }))).toBeLessThan(POSSIBLE);
  });
  it("finds another kind of top in the same colour possible at most", () => {
    expect(likeness(facts(), facts({ subcategory: "Cardigan" }))).toBeLessThan(SURE);
  });
  it("is never sure with few facts and says so when there are none", () => {
    const bare = { subcategory: null, pattern: null, length: null, layer: null };
    expect(likeness(facts(bare), facts(bare))).toBeLessThan(SURE);
    expect(likeness(facts(bare), facts(bare))).toBeGreaterThanOrEqual(POSSIBLE);
    expect(likeness(facts({ ...bare, colorHex: null }), facts())).toBeNull();
  });
  it("tells two shirts of one band apart by their text, but only as a question", () => {
    const shirt = facts({ lettering: "PALEFACE SWISS Cursed" });
    expect(likeness(shirt, facts({ lettering: "Paleface Swiss" }))).toBeGreaterThanOrEqual(SURE);
    const other = likeness(shirt, facts({ lettering: "World Tour 2023" }))!;
    expect(other).toBeLessThan(SURE);
    // Text that nobody read changes nothing.
    expect(likeness(shirt, facts())).toBe(likeness(facts(), facts()));
  });
  it("does not take a ring for a belt of the same colour", () => {
    const ring = facts({ category: "accessory", subcategory: "Ring", layer: null });
    expect(likeness(ring, { ...ring, subcategory: "Gürtel" })).toBeLessThan(POSSIBLE);
    expect(likeness(ring, { ...ring, subcategory: null })).toBeNull();
  });
});

describe("recognize", () => {
  it("asks the first time and knows the garment once the person has confirmed it", () => {
    expect(one(facts(), [own("hoodie")])).toEqual({ status: "possible_match", itemId: null, candidateIds: ["hoodie"] });
    expect(one(facts(), [own("hoodie")], [same("hoodie")])).toMatchObject({ status: "matched", itemId: "hoodie" });
  });
  it("believes the person when photo and closet disagree about the kind of garment", () => {
    const overshirt = own("overshirt", { category: "outerwear" });
    expect(one(facts(), [overshirt]).status).toBe("new_item");
    expect(one(facts(), [overshirt], [same("overshirt")])).toMatchObject({ status: "matched", itemId: "overshirt" });
  });
  it("asks again when there is a twin, even after a confirmation", () => {
    expect(one(facts(), [own("a"), own("b")], [same("a")])).toMatchObject({ status: "possible_match", itemId: null });
  });
  it("gives one own garment to one garment on the photo only", () => {
    expect(recognize([facts(), facts()], [own("a")], [same("a")]).map((m) => m.status)).toEqual(["matched", "possible_match"]);
  });
  it("does not offer a rejected garment again, but still does for a different find", () => {
    const no: Sighting = { itemId: "a", verdict: "other", facts: facts() };
    expect(one(facts(), [own("a")], [no])).toEqual({ status: "new_item", itemId: null, candidateIds: [] });
    expect(one(facts({ colorHex: "#6f6f6f", subcategory: "Pullover" }), [own("a", { colorHex: "#6f6f6f", subcategory: "Pullover" })], [no]).status).toBe("possible_match");
  });
  it("stays quiet about ignored garments", () => {
    expect(one(facts(), [own("a")], [{ itemId: null, verdict: "ignore", facts: facts() }])).toEqual({ status: "ignored", itemId: null, candidateIds: [] });
  });
  it("calls it new without a lookalike and uncertain when nobody described the own garment or the find", () => {
    expect(one(facts(), [own("red", { colorHex: "#b5302c" })]).status).toBe("new_item");
    const blank = { subcategory: null, colorName: null, colorHex: null, pattern: null, length: null, layer: null };
    expect(one(facts(), [own("blank", blank)])).toEqual({ status: "uncertain", itemId: null, candidateIds: ["blank"] });
    expect(one(null, [own("a")]).status).toBe("uncertain");
  });
  it("suggests the closest first, then those nobody described, three at most", () => {
    const blank = { subcategory: null, colorName: null, colorHex: null, pattern: null, length: null, layer: null };
    expect(one(facts(), [own("blank", blank), own("cardigan", { subcategory: "Cardigan" }), own("twin")]).candidateIds).toEqual(["twin", "cardigan", "blank"]);
  });
});
