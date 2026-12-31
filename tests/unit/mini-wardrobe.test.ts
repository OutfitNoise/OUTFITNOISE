import { describe, expect, it } from "vitest";
import { planDay } from "@/lib/domain/day";
import { bestLook, complete, repair, suggest } from "@/lib/domain/search";
import { itemIn, type Garment, type Look } from "@/lib/domain/types";
import { allRows, maxDiverse } from "../support/oracle";
import { garment, input, RAINY_MORNING } from "../support/wardrobe";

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

describe("completing an outfit that somebody began", () => {
  const ids = (looks: Look[]) => looks.map((l) => l.map((w) => w.itemId).sort().join(""));
  it("keeps every piece, fills the rest, and one other piece is enough for another idea", () => {
    const looks = ids(complete(input(wardrobe()), new Set(["H", "A", "J"])));
    expect(looks.sort()).toEqual(["AHJX", "AHJY"]);
  });
  it("keeps accessories, layers and a piece in the laundry, but adds only what is free", () => {
    const garments = [...wardrobe({ X: "lent", Y: "laundry" }), garment("Z", "shoes"), garment("P", "top", { layer: "mid" }), garment("R", "accessory")];
    for (const look of ids(complete(input(garments), new Set(["R", "P", "H"])))) expect(look).toMatch(/H.*P.*R.*Z/);
    expect(ids(complete(input(garments), new Set(["Y", "A"]))).every((look) => look.includes("Y") && look.includes("A"))).toBe(true);
    expect(complete(input(garments), new Set(["Y", "A"]))).not.toHaveLength(0);
  });
  it("respects pairs that were ruled out, and adds no trousers to a dress", () => {
    const restrictions = { neverTerms: [], excludedToday: new Set<string>(), pairs: [{ itemA: "A", itemB: "X", relation: "never_together" as const }] };
    expect(ids(complete(input(wardrobe(), { restrictions }), new Set(["A"]))).every((look) => !look.includes("X"))).toBe(true);
    for (const look of ids(complete(input([...wardrobe(), garment("D", "dress")]), new Set(["D"])))) expect(look).toMatch(/^D[JK][XY]$/);
  });
  it("offers nothing when nothing can be added", () => {
    const only = [garment("H", "pants"), garment("A", "top"), garment("X", "shoes")];
    expect(complete(input(only), new Set(["H", "A", "X"]))).toEqual([]);
    expect(complete(input(only), new Set(["fremd"]))).toEqual([]);
  });
});

describe("a jacket on a cold and rainy day", () => {
  it("comes along where one is free, and is never a must", () => {
    expect(itemIn(suggest(input(wardrobe())).suggestions[0].look, "outer")).toBeDefined();
    const none = suggest(input(wardrobe().filter((g) => g.category !== "outerwear")));
    expect(none.suggestions.length).toBeGreaterThan(0);
    expect(none.conflict).toBeNull();
  });
});

describe("a layer more on a warm day", () => {
  // The person likes both layers and wears them often, so only the weather speaks against them.
  const loved = { styleTags: ["classic"], colorName: "navy", wearCount: 30 };
  const taste = { contrast: 0, favoriteColors: ["navy"], styleTags: ["classic"], learned: new Map<string, number>() };
  const closet = [
    garment("shirt", "top", { warmth: 1 }), garment("knit", "top", { warmth: 3, layer: "mid", ...loved }), garment("trousers", "pants", { warmth: 2 }),
    garment("sneakers", "shoes", { warmth: 1 }), garment("jacket", "outerwear", { warmth: 2, waterproof: true, ...loved }),
  ];
  const wornAt = (morning: number, midday: number, rain = false) => {
    const weather = RAINY_MORNING.map((part, i) => ({ ...part, feels: i === 1 ? midday : morning, temperature: i === 1 ? midday : morning, rain }));
    const look = bestLook(input(closet, { taste, needs: planDay({ occasion: "casual", commute: "walk", weather }) }))!;
    return look.map((w) => w.itemId).filter((id) => id === "knit" || id === "jacket").sort();
  };
  it("stays at home when not even the morning needs it, but a jacket comes along against the rain", () => {
    expect(wornAt(22, 28)).toEqual([]);
    expect(wornAt(22, 28, true)).toEqual(["jacket"]);
    expect(wornAt(4, 9)).toEqual(["jacket", "knit"]);
  });
});

describe("the small wardrobe where bluffing is impossible", () => {
  it("shows three looks when everything is free, and four is the true maximum", () => {
    expect(suggest(input(wardrobe(), { pinnedId: "H" })).suggestions).toHaveLength(3);
    const rows = allRows({
      garments: wardrobe(), pairs: [], excluded: [], neverTerms: [], pinnedId: "H",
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
