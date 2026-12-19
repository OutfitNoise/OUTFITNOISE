// Independent brute force. Shares only plain data types with the engine: no pools, no kernel, no scoring, no distance helper.
import type { Garment, PairFact } from "@/lib/domain/types";

export type Case = {
  garments: Garment[];
  pairs: PairFact[];
  excluded: string[];
  neverTerms: string[];
  pinnedId: string | null;
  needsOuter: boolean;
};
/** top, mid, outer, bottom, dress, shoes */
export type Row = (string | null)[];

function usable(c: Case, g: Garment): boolean {
  if (g.neverWear || g.availability !== "available" || c.excluded.includes(g.id)) return false;
  return !c.neverTerms.some((t) => [g.subcategory, g.colorName, g.pattern, g.material, ...g.styleTags].includes(t));
}

function position(g: Garment): number {
  if (g.category === "top") return g.layer === "mid" ? 1 : 0;
  if (g.category === "outerwear") return 2;
  if (g.category === "pants" || g.category === "skirt") return 3;
  if (g.category === "dress") return 4;
  return g.category === "shoes" ? 5 : -1;
}

export function allRows(c: Case): Row[] {
  const at: Row[] = [0, 1, 2, 3, 4, 5].map((p) => [
    null,
    ...c.garments.filter((g) => position(g) === p && usable(c, g)).map((g) => g.id),
  ]);
  const rows: Row[] = [];
  for (const top of at[0])
    for (const mid of at[1])
      for (const outer of at[2])
        for (const bottom of at[3])
          for (const dress of at[4])
            for (const shoes of at[5]) {
              if (!shoes) continue;
              if (dress ? top || bottom : !((top || mid) && bottom)) continue;
              if (c.needsOuter && !outer) continue;
              const row = [top, mid, outer, bottom, dress, shoes];
              if (c.pinnedId && !row.includes(c.pinnedId)) continue;
              const clash = c.pairs.some(
                (p) => p.relation !== "fits_over" && row.includes(p.itemA) && row.includes(p.itemB),
              );
              if (!clash) rows.push(row);
            }
  return rows;
}

export function rowDistance(a: Row, b: Row): number {
  const differs = (p: number) => (a[p] && b[p] && a[p] !== b[p] ? 1 : 0);
  const layers = differs(1) + differs(2) + differs(5);
  if (!!a[4] !== !!b[4]) return layers + 2;
  const sameUpperLayer = (a[0] && b[0]) || (a[1] && b[1]);
  return layers + differs(0) + differs(3) + differs(4) + (a[4] || sameUpperLayer ? 0 : 1);
}

export function maxDiverse(rows: Row[], cap = 3): number {
  let best = 0;
  const grow = (chosen: Row[], from: number) => {
    best = Math.max(best, chosen.length);
    for (let i = from; i < rows.length && best < cap; i++) {
      if (chosen.every((r) => rowDistance(r, rows[i]) >= 2)) grow([...chosen, rows[i]], i + 1);
    }
  };
  grow([], 0);
  return best;
}

/** Fewest changed positions that remove `out`, stay in the same template and add no new layer. Null = impossible. */
export function minChanges(rows: Row[], current: Row, out: string): number | null {
  let best: number | null = null;
  for (const row of rows) {
    if (row.includes(out) || !!row[4] !== !!current[4]) continue;
    if (row.some((id, p) => id && !current[p])) continue;
    const n = row.filter((id, p) => id !== current[p]).length;
    if (best === null || n < best) best = n;
  }
  return best;
}
