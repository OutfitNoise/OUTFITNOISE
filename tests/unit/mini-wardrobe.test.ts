import { describe, expect, it } from "vitest";
import { repair, suggest } from "@/lib/domain/search";
import { itemIn, type Garment, type Look } from "@/lib/domain/types";
import { allRows, maxDiverse } from "../support/oracle";
import { garment, input } from "../support/wardrobe";

// The table from section 5 of the spec: trousers H, tops A B C, jackets J K, shoes X Y.
const wardrobe = (state: Record<string, Garment["availability"]> = {}) => [
  garment("H", "pants"),
  ...["A", "B", "C"].map((id) => garment(id, "top")),
  ...["J", "K"].map((id) => garment(id, "outerwear")),
  ...["X", "Y"].map((id) => garment(id, "shoes", { availability: state[id] ?? "available" })),
];
const HCJY: Look = [
  { slot: "bottom", itemId: "H" },
  { slot: "top", itemId: "C" },
  { slot: "outer", itemId: "J" },
  { slot: "shoes", itemId: "Y" },
];

describe("the small wardrobe where bluffing is impossible", () => {
  it("shows three looks when everything is free, and four is the true maximum", () => {
    expect(suggest(input(wardrobe(), { pinnedId: "H" })).suggestions).toHaveLength(3);
    const rows = allRows({
      garments: wardrobe(), pairs: [], excluded: [], neverTerms: [], pinnedId: "H", needsOuter: true,
    });
    expect(maxDiverse(rows, 99)).toBe(4);
  });

  it("shows exactly two with X lent and names the shoes as the limit", () => {
    const result = suggest(input(wardrobe({ X: "lent" }), { pinnedId: "H" }));
    expect(result.suggestions).toHaveLength(2);
    expect(result.proven).toBe(true);
    expect(result.scarceSlots).toEqual(["shoes"]);
  });

  it("finds nothing with Y in the laundry as well and proposes the smallest release", () => {
    const result = suggest(input(wardrobe({ X: "lent", Y: "laundry" }), { pinnedId: "H" }));
    expect(result.suggestions).toEqual([]);
    expect(result.conflict).toEqual({
      reason: "missing_slot",
      slots: ["shoes"],
      relaxation: { kind: "release", itemId: "Y", block: "laundry" },
    });
  });

  it("repairs H-C-J-Y to H-C-J-X with exactly one swap", () => {
    const result = repair(input(wardrobe({ Y: "laundry" }), { pinnedId: "H" }), HCJY, "Y");
    expect(result).toMatchObject({ kind: "replace", changes: [{ slot: "shoes", from: "Y", to: "X" }] });
    if (result.kind === "replace") expect(itemIn(result.look, "bottom")).toBe("H");
  });

  it("previews two changes when the only other shoes clash with the jacket", () => {
    const pairs = [{ itemA: "J", itemB: "X", relation: "never_together" as const }];
    const restrictions = { neverTerms: [], excludedToday: new Set<string>(), pairs };
    const result = repair(input(wardrobe({ Y: "lent" }), { pinnedId: "H", restrictions }), HCJY, "Y");
    expect(result).toMatchObject({
      kind: "preview",
      changes: [
        { slot: "outer", from: "J", to: "K" },
        { slot: "shoes", from: "Y", to: "X" },
      ],
    });
  });

  it("never claims impossibility when the search budget ran out", () => {
    const result = suggest(input(wardrobe({ X: "lent" }), { pinnedId: "H", budget: 5 }));
    expect(result.proven).toBe(false);
  });
});
