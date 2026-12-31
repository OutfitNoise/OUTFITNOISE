import type { DayNeeds } from "@/lib/domain/day";
import { spellings } from "@/lib/domain/vocabulary";
import { slotOf, type Garment, type Look, type PairFact, type PairRelation, type Slot } from "@/lib/domain/types";

/** Why a garment cannot be used today. Order = which reason is shown first. */
export type Block = "never_wear" | "never_term" | "not_packed" | "lent" | "laundry" | "not_today";

export type Restrictions = {
  neverTerms: string[];
  excludedToday: ReadonlySet<string>;
  pairs: PairFact[];
  /** On a journey only these are there. Undefined at home. */
  packed?: ReadonlySet<string>;
};

const normalize = (value: string) => value.trim().toLocaleLowerCase("de");

export function blockOf(garment: Garment, restrictions: Pick<Restrictions, "neverTerms" | "excludedToday" | "packed">): Block | null {
  if (garment.neverWear) return "never_wear";
  const terms = restrictions.neverTerms.length === 0 ? [] : [
    ...[garment.subcategory, ...garment.styleTags].flatMap((word) => (word ? [normalize(word)] : [])),
    // People write these rules in their own language, the garment carries ids.
    ...([["colors", garment.colorName], ["patterns", garment.pattern], ["materials", garment.material]] as const).flatMap(([kind, word]) => (word ? spellings(kind, word) : [])),
  ];
  if (restrictions.neverTerms.some((never) => terms.includes(normalize(never)))) return "never_term";
  if (restrictions.packed && !restrictions.packed.has(garment.id)) return "not_packed";
  if (garment.availability === "lent") return "lent";
  if (garment.availability === "laundry") return "laundry";
  if (restrictions.excludedToday.has(garment.id)) return "not_today";
  return null;
}

/** Confirmed facts about pairs, answered in both directions. */
export class PairBook {
  private readonly facts = new Map<string, Map<string, PairRelation>>();
  constructor(facts: PairFact[]) {
    for (const { itemA, itemB, relation } of facts) {
      const known = this.facts.get(itemA);
      if (known) known.set(itemB, relation);
      else this.facts.set(itemA, new Map([[itemB, relation]]));
    }
  }
  relation(inner: string, outer: string): PairRelation | undefined {
    return this.facts.get(inner)?.get(outer);
  }
  forbids(a: string, b: string): boolean {
    const ab = this.relation(a, b);
    const ba = this.relation(b, a);
    return ab === "never_together" || ba === "never_together" || ab === "not_over" || ba === "not_over";
  }
}

/** The slots a complete look must fill. A pullover may be worn over a shirt or on its own. A jacket is never a must, whatever the weather. */
export const TEMPLATES = {
  twoPiece: ["bottom", "top", "shoes"],
  knit: ["bottom", "mid", "shoes"],
  dress: ["dress", "shoes"],
} as const satisfies Record<string, readonly Slot[]>;
export const templateOf = (slots: { has(slot: Slot): boolean }): readonly Slot[] =>
  slots.has("dress") ? TEMPLATES.dress : slots.has("mid") && !slots.has("top") ? TEMPLATES.knit : TEMPLATES.twoPiece;

export type Violation =
  | { kind: "unknown_item"; itemId: string }
  | { kind: "blocked"; itemId: string; block: Block }
  | { kind: "wrong_slot"; itemId: string }
  | { kind: "duplicate"; itemId: string }
  | { kind: "slot_taken"; slot: Slot }
  | { kind: "missing_slot"; slot: Slot }
  | { kind: "forbidden_pair"; itemIds: [string, string] }
  | { kind: "pinned_missing"; itemId: string };

/**
 * The one judge for "may this be worn". The search, AI answers, the builder and every save go through it.
 * An empty result means allowed.
 */
export function checkLook(
  look: Look,
  context: {
    garments: ReadonlyMap<string, Garment>;
    restrictions: Restrictions;
    pairs?: PairBook;
    pinnedId?: string | null;
  },
): Violation[] {
  const { garments, restrictions } = context;
  const pairs = context.pairs ?? new PairBook(restrictions.pairs);
  const violations: Violation[] = [];
  const seen = new Set<string>();
  const slots = new Set<Slot>();
  for (const { slot, itemId } of look) {
    if (seen.has(itemId)) violations.push({ kind: "duplicate", itemId });
    seen.add(itemId);
    if (slot !== "accessory" && slots.has(slot)) violations.push({ kind: "slot_taken", slot });
    slots.add(slot);
    const garment = garments.get(itemId);
    if (!garment) {
      violations.push({ kind: "unknown_item", itemId });
      continue;
    }
    if (slotOf(garment) !== slot) violations.push({ kind: "wrong_slot", itemId });
    const block = blockOf(garment, restrictions);
    if (block) violations.push({ kind: "blocked", itemId, block });
  }
  for (const slot of templateOf(slots)) if (!slots.has(slot)) violations.push({ kind: "missing_slot", slot });
  if (slots.has("dress")) {
    for (const slot of ["top", "bottom"] as const) if (slots.has(slot)) violations.push({ kind: "slot_taken", slot });
  }
  for (let i = 0; i < look.length; i++) {
    for (let j = i + 1; j < look.length; j++) {
      if (pairs.forbids(look[i].itemId, look[j].itemId)) {
        violations.push({ kind: "forbidden_pair", itemIds: [look[i].itemId, look[j].itemId] });
      }
    }
  }
  if (context.pinnedId && !seen.has(context.pinnedId)) {
    violations.push({ kind: "pinned_missing", itemId: context.pinnedId });
  }
  return violations;
}

const ESSENTIAL: readonly Slot[] = ["top", "mid", "outer", "bottom", "dress", "shoes"];

/**
 * Number of essential positions with a different garment. Leaving a layer out is not a new idea and counts zero;
 * dress against two-piece counts as both positions it covers, and a shirt against a pullover as one.
 */
export function lookDistance(a: Look, b: Look): number {
  const inA = new Map(a.map((w) => [w.slot, w.itemId]));
  const inB = new Map(b.map((w) => [w.slot, w.itemId]));
  if (inA.has("dress") !== inB.has("dress")) {
    return 2 + (["mid", "outer", "shoes"] as const).filter((s) => inA.has(s) && inB.has(s) && inA.get(s) !== inB.get(s)).length;
  }
  const shirtAgainstKnit = !inA.has("dress") && !(["top", "mid"] as const).some((s) => inA.has(s) && inB.has(s)) ? 1 : 0;
  return shirtAgainstKnit + ESSENTIAL.filter((s) => inA.has(s) && inB.has(s) && inA.get(s) !== inB.get(s)).length;
}
export const MIN_DISTANCE = 2;

export type { DayNeeds };
