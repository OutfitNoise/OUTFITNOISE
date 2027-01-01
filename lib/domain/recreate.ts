import { likeness, POSSIBLE, type Facts } from "@/lib/domain/recognize";
import { slotOf, type Slot } from "@/lib/domain/types";

/** One garment of the look in the picture. `name` is for the person, in their language. */
export type PicturedGarment = { name: string; facts: Facts };
/** An own piece in the look as the model proposes it. `garment`: its counterpart in the picture, starting at 1. */
export type Part = { itemId: string; garment: number | null; match: "close" | "similar"; note: string };

/** "added": an outfit needs it, but the picture does not show it. */
export type Verdict = "close" | "similar" | "missing" | "added";
export type Line = { /** What the picture shows. */ name: string | null; category: Facts["category"]; verdict: Verdict; /** The own piece. */ itemId: string | null; note: string | null };
export const CLOSENESS = ["near", "direction", "idea"] as const;
export type Closeness = (typeof CLOSENESS)[number];

const REGION: Record<Slot, string> = { top: "upper", mid: "upper", outer: "upper", dress: "dress", bottom: "lower", shoes: "feet", accessory: "accessory" };
/** A cardigan can stand in for a jacket and a dress for top and skirt, but shoes never for trousers. */
function canStandIn(piece: Slot, garment: Slot): boolean {
  const [a, b] = [REGION[piece], REGION[garment]];
  const body = (region: string) => region === "upper" || region === "lower";
  return a === b || (a === "dress" && body(b)) || (b === "dress" && body(a));
}

/**
 * Every garment of the picture with its own counterpart, then what was added. The model is not the judge of its own work:
 * "close" stays only when the stored facts of the piece agree in kind and colour.
 */
export function linesOf(garments: PicturedGarment[], parts: Part[], own: ReadonlyMap<string, Facts>): Line[] {
  const counterpart = new Map<number, Part>();
  const added: Part[] = [];
  for (const part of parts) {
    const at = (part.garment ?? 0) - 1;
    const fits = garments[at] && !counterpart.has(at) && canStandIn(slotOf(own.get(part.itemId)!), slotOf(garments[at].facts));
    if (fits) counterpart.set(at, part); else added.push(part);
  }
  return [
    ...garments.map(({ name, facts }, at): Line => {
      const part = counterpart.get(at);
      if (!part) return { name, category: facts.category, verdict: "missing", itemId: null, note: null };
      const close = part.match === "close" && (likeness(facts, own.get(part.itemId)!) ?? 0) >= POSSIBLE;
      return { name, category: facts.category, verdict: close ? "close" : "similar", itemId: part.itemId, note: part.note || null };
    }),
    ...added.map((part): Line => ({ name: null, category: own.get(part.itemId)!.category, verdict: "added", itemId: part.itemId, note: part.note || null })),
  ];
}

const POINTS: Record<Verdict, number> = { close: 1, similar: 0.5, missing: 0, added: 0 };
/** How near the whole look comes to the picture. Accessories only count when the picture shows nothing else. */
export function closenessOf(lines: Line[]): Closeness {
  const seen = lines.filter((line) => line.verdict !== "added");
  const clothes = seen.filter((line) => line.category !== "accessory");
  const counted = clothes.length ? clothes : seen;
  const share = counted.reduce((sum, { verdict }) => sum + POINTS[verdict], 0) / Math.max(1, counted.length);
  if (share >= 0.75 && counted.every(({ verdict }) => verdict !== "missing")) return "near";
  return share >= 0.5 ? "direction" : "idea";
}
