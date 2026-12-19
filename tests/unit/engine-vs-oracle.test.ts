import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkLook } from "@/lib/domain/rules";
import { repair, suggest } from "@/lib/domain/search";
import type { Garment, Look, PairFact, Slot } from "@/lib/domain/types";
import { allRows, maxDiverse, minChanges, type Case, type Row } from "../support/oracle";
import { clientDay, garment, input } from "../support/wardrobe";

const SEED = 20261218;
const RUNS = Number(process.env.PROPERTY_RUNS ?? 10_000);
const SLOT_AT: Slot[] = ["top", "mid", "outer", "bottom", "dress", "shoes"];
const toRow = (look: Look): Row => SLOT_AT.map((s) => look.find((w) => w.slot === s)?.itemId ?? null);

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

const cases = fc
  .record({
    // Every wardrobe starts with the categories a look needs; whether they are free stays random.
    core: fc.tuple(spec, spec, spec, spec),
    specs: fc.array(spec, { minLength: 2, maxLength: 9 }),
    pairs: fc.array(fc.tuple(fc.nat(11), fc.nat(11), relation), { maxLength: 6 }),
    excluded: fc.array(fc.nat(11), { maxLength: 2 }),
    neverTerms: fc.constantFrom<string[]>([], [], ["gelb"]),
    pin: fc.oneof({ weight: 2, arbitrary: fc.constant(null) }, { weight: 1, arbitrary: fc.nat(11) }),
    needsOuter: fc.boolean(),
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
      needsOuter: raw.needsOuter,
    };
  });

const toInput = (c: Case) =>
  input(c.garments, {
    pinnedId: c.pinnedId,
    needs: { ...clientDay, needsOuter: c.needsOuter },
    restrictions: { neverTerms: c.neverTerms, excludedToday: new Set(c.excluded), pairs: c.pairs },
  });

describe(`engine against complete enumeration (seed ${SEED}, ${RUNS} cases each)`, () => {
  it("finds the true number of different looks, only legal ones, and never an empty answer for a solvable case", () => {
    const count = { none: 0, one: 0, two: 0, three: 0 };
    fc.assert(
      fc.property(cases, (c) => {
        const rows = allRows(c);
        const legal = new Set(rows.map((r) => r.join()));
        const result = suggest(toInput(c));
        const expected = maxDiverse(rows);
        count[(["none", "one", "two", "three"] as const)[expected]]++;
        expect(result.proven).toBe(true);
        expect(result.suggestions).toHaveLength(expected);
        for (const s of result.suggestions) expect(legal.has(toRow(s.look).join())).toBe(true);
        expect(result.conflict === null).toBe(expected > 0);

        const fix = result.conflict?.relaxation;
        if (!fix) return;
        const relaxed: Case =
          fix.kind === "waive_outer" ? { ...c, needsOuter: false }
          : fix.kind === "unpin" ? { ...c, pinnedId: null }
          : {
              ...c,
              excluded: c.excluded.filter((e) => e !== fix.itemId),
              garments: c.garments.map((g) => (g.id === fix.itemId ? { ...g, availability: "available" } : g)),
            };
        expect(allRows(relaxed).length).toBeGreaterThan(0);
      }),
      { seed: SEED, numRuns: RUNS },
    );
    console.log("looks possible per case", count);
    expect(Math.min(...Object.values(count))).toBeGreaterThan(RUNS / 100);
  });

  it("repairs with the true minimum number of changes and keeps the pinned garment", () => {
    const seen = { replace: 0, preview: 0, none: 0 };
    fc.assert(
      fc.property(cases, fc.nat(5), (c, pick) => {
        const first = suggest(toInput(c)).suggestions[0];
        if (!first) return;
        const out = first.look[pick % first.look.length].itemId;
        const after: Case = { ...c, excluded: [...c.excluded, out] };
        const result = repair(toInput(after), first.look, out);
        const expected = minChanges(allRows(after), toRow(first.look), out);
        seen[result.kind]++;
        if (expected === null) {
          expect(result).toMatchObject({ kind: "none", proven: true });
          return;
        }
        if (result.kind === "none") throw new Error(`missed a repair with ${expected} changes`);
        expect(result.changes).toHaveLength(expected);
        expect(result.kind).toBe(expected === 1 ? "replace" : "preview");
        const context = {
          garments: new Map(after.garments.map((g) => [g.id, g])),
          restrictions: toInput(after).restrictions,
          pinnedId: c.pinnedId,
        };
        expect(checkLook(result.look, context)).toEqual([]);
      }),
      { seed: SEED, numRuns: RUNS },
    );
    console.log("repairs", seen);
    expect(Math.min(...Object.values(seen))).toBeGreaterThan(0);
  });
});
