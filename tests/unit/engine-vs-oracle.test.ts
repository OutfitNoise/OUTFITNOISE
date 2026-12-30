import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { checkLook } from "@/lib/domain/rules";
import { repair, suggest } from "@/lib/domain/search";
import { cases, toInput, toRow } from "../support/cases";
import { allRows, maxDiverse, minChanges, type Case } from "../support/oracle";

const SEED = 20261218;
const RUNS = Number(process.env.PROPERTY_RUNS ?? 10_000);

describe(`engine against complete enumeration (seed ${SEED}, ${RUNS} cases each)`, () => {
  it("finds the true number of different looks, only legal ones, and never an empty answer for a solvable case", async () => {
    const count = { none: 0, one: 0, two: 0, three: 0 };
    await fc.assert(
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
          fix.kind === "unpin" ? { ...c, pinnedId: null }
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

  it("repairs with the true minimum number of changes and keeps the pinned garment", async () => {
    const seen = { replace: 0, preview: 0, none: 0 };
    await fc.assert(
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
