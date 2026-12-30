import * as fc from "fast-check";
import type { Garment, Look, PairFact, Slot } from "@/lib/domain/types";
import type { Case, Row } from "./oracle";
import { garment, input } from "./wardrobe";

const SLOT_AT: Slot[] = ["top", "mid", "outer", "bottom", "dress", "shoes"];
export const toRow = (look: Look): Row => SLOT_AT.map((s) => look.find((w) => w.slot === s)?.itemId ?? null);

const spec = fc.record({
  category: fc.constantFrom<Garment["category"]>("top", "top", "pants", "skirt", "dress", "outerwear", "shoes", "shoes"),
  mid: fc.boolean(),
  availability: fc.constantFrom<Garment["availability"]>(...Array(8).fill("available"), "laundry", "lent"),
  neverWear: fc.integer({ min: 0, max: 19 }).map((n) => n === 0),
  colorName: fc.constantFrom("grün", "schwarz", "gelb", null),
  colorHex: fc.constantFrom("#2f5d3a", "#111111", "#e8d24a", null),
  warmth: fc.constantFrom(null, 1, 3, 5),
  waterproof: fc.constantFrom(null, true, false),
});
const relation = fc.constantFrom<PairFact["relation"]>("not_over", "never_together", "fits_over");

const CORE: Garment["category"][] = ["pants", "top", "shoes", "outerwear"];

/** Small wardrobes with everything that can get in the way of a look. */
export const cases = fc
  .record({
    // Every wardrobe starts with the categories a look needs; whether they are free stays random.
    core: fc.tuple(spec, spec, spec, spec),
    specs: fc.array(spec, { minLength: 2, maxLength: 9 }),
    pairs: fc.array(fc.tuple(fc.nat(11), fc.nat(11), relation), { maxLength: 6 }),
    excluded: fc.array(fc.nat(11), { maxLength: 2 }),
    neverTerms: fc.constantFrom<string[]>([], [], ["gelb"]),
    pin: fc.oneof({ weight: 2, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: fc.nat(11) }),
  })
  .map((raw): Case => {
    const core = raw.core.map((s, i) => ({ ...s, mid: false, category: CORE[i] }));
    const garments = [...core, ...raw.specs].map(({ mid, category, ...rest }, i) =>
      garment(`g${i}`, category, { ...rest, layer: category === "top" ? (mid ? "mid" : "base") : null }),
    );
    const id = (i: number) => `g${i % garments.length}`;
    const pairs = new Map<string, PairFact>();
    for (const [a, b, kind] of raw.pairs) {
      if (id(a) !== id(b)) pairs.set(`${id(a)}|${id(b)}`, { itemA: id(a), itemB: id(b), relation: kind });
    }
    return {
      garments,
      pairs: [...pairs.values()],
      excluded: raw.excluded.map(id),
      neverTerms: raw.neverTerms,
      pinnedId: raw.pin === null ? null : id(raw.pin),
    };
  });

export const toInput = (c: Case) =>
  input(c.garments, {
    pinnedId: c.pinnedId,
    restrictions: { neverTerms: c.neverTerms, excludedToday: new Set(c.excluded), pairs: c.pairs },
  });
