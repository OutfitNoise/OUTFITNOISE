import type { DayNeeds } from "@/lib/domain/day";
import {
  blockOf, checkLook, lookDistance, MIN_DISTANCE, PairBook, templateOf, TEMPLATES, type Block, type Restrictions,
} from "@/lib/domain/rules";
import {
  createScorer, scoreGarment, scoreLook, scorePair, type History, type Scorer, type Taste,
} from "@/lib/domain/score";
import { lookKey, slotOf, type Garment, type Look, type Slot } from "@/lib/domain/types";

export type SearchInput = {
  garments: Garment[];
  restrictions: Restrictions;
  needs: DayNeeds;
  taste: Taste;
  history: History;
  pinnedId?: string | null;
  /** In how many essential positions two looks have to differ. */
  minDistance?: number;
  /** Upper bound for combinations checked by the exact phase. */
  budget?: number;
};

export type Role = "favorite" | "surprise" | "practical";
export type Suggestion = { look: Look; role: Role; score: number };

export type Relaxation =
  | { kind: "release"; itemId: string; block: Exclude<Block, "never_wear" | "never_term"> }
  | { kind: "unpin"; itemId: string };
export type Conflict = {
  reason: "pinned_blocked" | "missing_slot" | "pairs_exclude_each_other";
  slots: Slot[];
  /** Smallest single change that makes a look possible, if one exists. */
  relaxation: Relaxation | null;
};

export type SuggestResult = {
  suggestions: Suggestion[];
  /** True when fewer than three is proven to be the maximum. False means the search stopped early. */
  proven: boolean;
  /** Essential slots with only one free garment, which is why there are fewer than three looks. */
  scarceSlots: Slot[];
  conflict: Conflict | null;
};

const WANTED = 3;
const DEFAULT_BUDGET = 2_000_000;
const BEAM = 48;
const POOL_LIMIT = 80;
/** Fill order: what is hardest to match goes first. */
const ORDER: Slot[] = ["dress", "bottom", "top", "outer", "shoes", "mid"];

type Problem = {
  byId: Map<string, Garment>;
  pools: Map<Slot, Garment[]>;
  pairs: PairBook;
  scorer: Scorer;
  pinned: Garment | null;
  input: SearchInput;
};

function buildProblem(input: SearchInput): Problem {
  const pairs = new PairBook(input.restrictions.pairs);
  const scorer = createScorer({ needs: input.needs, taste: input.taste, history: input.history, pairs });
  const byId = new Map(input.garments.map((g) => [g.id, g]));
  const pinned = input.pinnedId ? (byId.get(input.pinnedId) ?? null) : null;
  const pools = new Map<Slot, Garment[]>();
  for (const garment of input.garments) {
    if (blockOf(garment, input.restrictions)) continue;
    const slot = slotOf(garment);
    if (pinned && slot === slotOf(pinned) && slot !== "accessory" && garment.id !== pinned.id) continue;
    if (pinned && pairs.forbids(garment.id, pinned.id)) continue;
    const pool = pools.get(slot);
    if (pool) pool.push(garment);
    else pools.set(slot, [garment]);
  }
  return { byId, pools, pairs, scorer, pinned, input };
}

const pinnedIsUnusable = (input: SearchInput, problem: Problem) =>
  !!input.pinnedId && (!problem.pinned || blockOf(problem.pinned, input.restrictions) !== null);

type PlannedSlot = { slot: Slot; optional: boolean };

/** Slots per template with "may stay empty". Templates that cannot hold the pinned garment drop out. */
function plans(problem: Problem): PlannedSlot[][] {
  const pinnedSlot = problem.pinned ? slotOf(problem.pinned) : null;
  const result: PlannedSlot[][] = [];
  for (const template of Object.values(TEMPLATES)) {
    const required = new Set<Slot>(template);
    if (pinnedSlot === "dress" && !required.has("dress")) continue;
    if (pinnedSlot === "top" && !required.has("top")) continue;
    if ((pinnedSlot === "top" || pinnedSlot === "bottom") && required.has("dress")) continue;
    if (pinnedSlot && pinnedSlot !== "accessory") required.add(pinnedSlot);
    const slots = ORDER.filter((s) => required.has(s) || s === "outer" || s === "mid");
    result.push(slots.map((slot) => ({ slot, optional: !required.has(slot) })));
  }
  return result;
}

const allowedWith = (problem: Problem, look: Look, garment: Garment) =>
  look.every((w) => !problem.pairs.forbids(w.itemId, garment.id));

const seed = (problem: Problem): Look =>
  problem.pinned && slotOf(problem.pinned) === "accessory" ? [{ slot: "accessory", itemId: problem.pinned.id }] : [];

function satisfied(problem: Problem, look: Look): boolean {
  return (
    checkLook(look, {
      garments: problem.byId,
      restrictions: problem.input.restrictions,
      pairs: problem.pairs,
      pinnedId: problem.pinned?.id,
    }).length === 0
  );
}

type Emphasis = (garment: Garment, slot: Slot) => number;
type State = { look: Look; score: number };

/** Fast phase: a beam over the full pools. Finds very good looks, proves nothing. */
function beam(problem: Problem, emphasis: Emphasis, accept: (look: Look) => boolean): Look | null {
  const { scorer, byId } = problem;
  const total = (look: Look) =>
    scoreLook(scorer, look, byId) + look.reduce((n, w) => n + emphasis(byId.get(w.itemId)!, w.slot), 0);
  let best: State | null = null;

  for (const plan of plans(problem)) {
    let states: State[] = [{ look: seed(problem), score: 0 }];
    for (const { slot, optional } of plan) {
      const pool = (problem.pools.get(slot) ?? [])
        .map((g) => ({ g, own: scoreGarment(scorer, g, slot) + emphasis(g, slot) }))
        .sort((a, b) => b.own - a.own)
        .slice(0, POOL_LIMIT);
      const next: State[] = optional ? [...states] : [];
      for (const state of states) {
        for (const { g, own } of pool) {
          if (!allowedWith(problem, state.look, g)) continue;
          let score = state.score + own;
          for (const w of state.look) {
            score += scorePair(scorer, byId.get(w.itemId)!, g) * (w.slot === "accessory" ? 0.3 : 1);
          }
          next.push({ look: [...state.look, { slot, itemId: g.id }], score });
        }
      }
      // Layers are judged by the warmth of the whole look, so the cheap running score is not enough from the outer layer on.
      const isLayer = ORDER.indexOf(slot) >= ORDER.indexOf("outer");
      states = next
        .map((s) => ({ state: s, rank: isLayer ? total(s.look) : s.score }))
        .sort((a, b) => b.rank - a.rank)
        .slice(0, BEAM)
        .map((s) => s.state);
    }
    for (const { look } of states) {
      if (!accept(look) || !satisfied(problem, look)) continue;
      const score = total(look);
      if (!best || score > best.score) best = { look, score };
    }
  }
  return best?.look ?? null;
}

/**
 * Exact phase. Garments without any pair ban are interchangeable for the question "does a look exist", and three
 * looks use at most three garments per slot. So the three best of them plus everything with a ban keep the answer exact.
 */
function kernel(problem: Problem, keep: number): Map<Slot, Garment[]> {
  const banned = new Set<string>();
  for (const pair of problem.input.restrictions.pairs) {
    if (pair.relation !== "fits_over") banned.add(pair.itemA).add(pair.itemB);
  }
  const result = new Map<Slot, Garment[]>();
  for (const [slot, pool] of problem.pools) {
    const ranked = pool
      .map((g) => ({ g, own: scoreGarment(problem.scorer, g, slot) }))
      .sort((a, b) => b.own - a.own)
      .map((x) => x.g);
    result.set(slot, [
      ...ranked.filter((g) => !banned.has(g.id)).slice(0, keep),
      ...ranked.filter((g) => banned.has(g.id)),
    ]);
  }
  return result;
}

type Budget = { left: number };

function* enumerate(problem: Problem, budget: Budget, keep = WANTED): Generator<Look> {
  const pools = kernel(problem, keep);
  for (const plan of plans(problem)) {
    const walk = function* (index: number, look: Look): Generator<Look> {
      if (index === plan.length) {
        yield look;
        return;
      }
      const { slot, optional } = plan[index];
      for (const garment of pools.get(slot) ?? []) {
        if (--budget.left <= 0) return;
        if (allowedWith(problem, look, garment)) yield* walk(index + 1, [...look, { slot, itemId: garment.id }]);
      }
      if (optional) yield* walk(index + 1, look);
    };
    yield* walk(0, seed(problem));
  }
}

/** Largest set (up to three) of looks that differ pairwise in two essential positions. */
function exactSet(problem: Problem): { looks: Look[]; proven: boolean } {
  const budget: Budget = { left: problem.input.budget ?? DEFAULT_BUDGET };
  const all = [...enumerate(problem, budget)]
    .map((look) => ({ look, score: scoreLook(problem.scorer, look, problem.byId) }))
    .sort((a, b) => b.score - a.score)
    .map((l) => l.look);
  const far = (a: Look, b: Look) => {
    budget.left--;
    return lookDistance(a, b) >= (problem.input.minDistance ?? MIN_DISTANCE);
  };
  let best: Look[] = all.slice(0, 1);
  for (let i = 0; i < all.length && budget.left > 0 && best.length < WANTED; i++) {
    const partners: Look[] = [];
    for (let j = i + 1; j < all.length && budget.left > 0; j++) if (far(all[i], all[j])) partners.push(all[j]);
    if (partners.length > 0 && best.length < 2) best = [all[i], partners[0]];
    for (let a = 0; a < partners.length && budget.left > 0 && best.length < WANTED; a++) {
      for (let b = a + 1; b < partners.length && budget.left > 0; b++) {
        if (far(partners[a], partners[b])) {
          best = [all[i], partners[a], partners[b]];
          break;
        }
      }
    }
  }
  return { looks: best, proven: best.length === WANTED || budget.left > 0 };
}

function isPossible(input: SearchInput): boolean {
  const problem = buildProblem(input);
  if (pinnedIsUnusable(input, problem)) return false;
  for (const look of enumerate(problem, { left: input.budget ?? DEFAULT_BUDGET })) {
    if (satisfied(problem, look)) return true;
  }
  return false;
}

type TemporaryBlock = Exclude<Block, "never_wear" | "never_term">;
const RELEASE_ORDER: Record<TemporaryBlock, number> = { not_today: 0, laundry: 1, lent: 2, not_packed: 3 };
const isTemporary = (block: Block | null): block is TemporaryBlock => block !== null && block in RELEASE_ORDER;

/** On a journey the whole closet at home is out of reach. So many pieces are enough to find one that helps. */
const RELEASES_TRIED = 40;
/** Tries single changes from the cheapest to the most intrusive one. */
function findRelaxation(input: SearchInput, problem: Problem, missing: Slot[]): Relaxation | null {
  const releasable = input.garments
    .flatMap((g) => {
      const block = blockOf(g, input.restrictions);
      return isTemporary(block) ? [{ g, block }] : [];
    })
    .filter(({ g }) => missing.length === 0 || missing.includes(slotOf(g)) || g.id === input.pinnedId)
    .sort((a, b) => RELEASE_ORDER[a.block] - RELEASE_ORDER[b.block])
    .slice(0, RELEASES_TRIED);
  for (const { g, block } of releasable) {
    const excludedToday = new Set(input.restrictions.excludedToday);
    excludedToday.delete(g.id);
    const packed = input.restrictions.packed && new Set([...input.restrictions.packed, g.id]);
    const garments = input.garments.map((x) => (x.id === g.id ? { ...x, availability: "available" as const } : x));
    if (isPossible({ ...input, garments, restrictions: { ...input.restrictions, excludedToday, packed } })) {
      return { kind: "release", itemId: g.id, block };
    }
  }
  if (input.pinnedId && isPossible({ ...input, pinnedId: null })) return { kind: "unpin", itemId: input.pinnedId };
  return null;
}

function explainConflict(input: SearchInput, problem: Problem): Conflict {
  const pinnedBlocked = pinnedIsUnusable(input, problem);
  const missing =
    plans(problem)
      .map((plan) => plan.filter((p) => !p.optional && !problem.pools.get(p.slot)?.length).map((p) => p.slot))
      .sort((a, b) => a.length - b.length)[0] ?? [];
  return {
    reason: pinnedBlocked ? "pinned_blocked" : missing.length > 0 ? "missing_slot" : "pairs_exclude_each_other",
    slots: missing,
    relaxation: findRelaxation(input, problem, missing),
  };
}

/** One favourite, one unusual and one practical look, as far apart as the wardrobe allows. */
function fastSet(problem: Problem): Look[] {
  const { needs, history } = problem.input;
  const favorite = beam(problem, () => 0, () => true);
  if (!favorite) return [];
  const looks = [favorite];
  const used = new Set(favorite.map((w) => w.itemId));
  const reuse = (g: Garment) => (used.has(g.id) ? -1.2 : 0);
  const apart = (look: Look) => looks.every((other) => lookDistance(other, look) >= (problem.input.minDistance ?? MIN_DISTANCE));

  const surprise = beam(
    problem,
    (g) => reuse(g) + (g.wearCount === 0 ? 0.5 : -Math.min(0.4, g.wearCount * 0.05)),
    (look) => apart(look) && !history.wornCombos.has(lookKey(look)),
  );
  if (surprise) {
    looks.push(surprise);
    for (const w of surprise) used.add(w.itemId);
  }
  const practical = beam(
    problem,
    (g, slot) =>
      reuse(g) +
      (g.waterproof && (slot === "outer" || slot === "shoes") && needs.wet ? 0.8 : 0) +
      (g.wearCount > 0 ? 0.2 : 0),
    apart,
  );
  if (practical) looks.push(practical);
  return looks;
}

function assignRoles(problem: Problem, looks: Look[]): Suggestion[] {
  const weatherproof = (look: Look) =>
    look.filter((w) => (w.slot === "outer" || w.slot === "shoes") && problem.byId.get(w.itemId)!.waterproof === true).length;
  const [first, ...rest] = looks
    .map((look) => ({ look, score: scoreLook(problem.scorer, look, problem.byId) }))
    .sort((a, b) => b.score - a.score);
  rest.sort((a, b) => weatherproof(a.look) - weatherproof(b.look));
  return [
    { ...first, role: "favorite" },
    ...rest.map((r, i): Suggestion => ({ ...r, role: rest.length > 1 && i === rest.length - 1 ? "practical" : "surprise" })),
  ];
}

export function suggest(input: SearchInput): SuggestResult {
  const problem = buildProblem(input);
  if (pinnedIsUnusable(input, problem)) {
    return { suggestions: [], proven: true, scarceSlots: [], conflict: explainConflict(input, problem) };
  }
  let looks = fastSet(problem);
  let proven = true;
  if (looks.length < WANTED) {
    const exact = exactSet(problem);
    proven = exact.proven;
    if (exact.looks.length > looks.length) looks = exact.looks;
  }
  looks = looks.filter((look) => satisfied(problem, look));
  if (looks.length === 0) {
    return { suggestions: [], proven, scarceSlots: [], conflict: proven ? explainConflict(input, problem) : null };
  }
  const suggestions = assignRoles(problem, looks);
  const pinnedSlot = problem.pinned ? slotOf(problem.pinned) : null;
  const scarceSlots =
    suggestions.length < WANTED
      ? suggestions[0].look
          .map((w) => w.slot)
          .filter((s) => s !== pinnedSlot && s !== "accessory" && problem.pools.get(s)?.length === 1)
      : [];
  return { suggestions, proven, scarceSlots, conflict: null };
}

/**
 * The best look alone, for whoever plans many days at once. `taken` are looks it must not repeat, neither as they are nor
 * with a layer more or less. Null means that there is none.
 */
export function bestLook(input: SearchInput, taken: Look[] = []): Look | null {
  const problem = buildProblem(input);
  if (pinnedIsUnusable(input, problem)) return null;
  const isNew = (look: Look) => taken.every((other) => lookDistance(other, look) > 0);
  const fast = beam(problem, () => 0, isNew);
  if (fast) return fast;
  // The beam can miss a look when little is left. As many garments per slot as there are looks to avoid, and one more, are enough to find it.
  let best: State | null = null;
  for (const look of enumerate(problem, { left: input.budget ?? DEFAULT_BUDGET / 10 }, taken.length + 1)) {
    if (!isNew(look) || !satisfied(problem, look)) continue;
    const score = scoreLook(problem.scorer, look, problem.byId);
    if (!best || score > best.score) best = { look, score };
  }
  return best?.look ?? null;
}

/** What may still join the pieces somebody laid out: only free positions, and nothing they ruled out next to one of them. */
export function joinable<G extends Garment>(garments: G[], laid: Garment[], pairs: PairBook): G[] {
  const taken = new Set(laid.map(slotOf));
  if (taken.has("dress")) taken.add("top").add("bottom");
  else if (taken.has("top") || taken.has("bottom")) taken.add("dress");
  taken.delete("accessory");
  return garments.filter((g) => !taken.has(slotOf(g)) && laid.every((l) => l.id !== g.id && !pairs.forbids(l.id, g.id)));
}

/**
 * Looks that keep every piece the person laid out and fill the free positions. They may differ in a single piece, because
 * little is left to choose. The laid out pieces count as available: somebody may plan with a shirt that is in the laundry
 * or was left at home.
 */
export function complete(input: SearchInput, laidOut: ReadonlySet<string>): Look[] {
  const laid = input.garments.filter((g) => laidOut.has(g.id)).map((g) => ({ ...g, availability: "available" as const, neverWear: false }));
  const lead = laid.find((g) => slotOf(g) !== "accessory") ?? laid[0];
  if (!lead) return [];
  const garments = [...laid, ...joinable(input.garments, laid, new PairBook(input.restrictions.pairs))];
  const restrictions = {
    ...input.restrictions,
    excludedToday: new Set([...input.restrictions.excludedToday].filter((id) => !laidOut.has(id))),
    packed: input.restrictions.packed && new Set([...input.restrictions.packed, ...laidOut]),
  };
  return suggest({ ...input, garments, restrictions, pinnedId: lead.id, minDistance: 1 }).suggestions
    .map(({ look }) => [...look, ...laid.filter((g) => itemIsMissing(look, g.id)).map((g) => ({ slot: slotOf(g), itemId: g.id }))])
    .filter((look) => look.length > laid.length && checkLook(look, { garments: new Map(garments.map((g) => [g.id, g])), restrictions }).length === 0);
}
const itemIsMissing = (look: Look, id: string) => !look.some((w) => w.itemId === id);

export type Change = { slot: Slot; from: string; to: string | null };
export type RepairResult =
  | { kind: "replace"; look: Look; changes: Change[]; options: string[] }
  | { kind: "preview"; look: Look; changes: Change[] }
  | { kind: "none"; proven: boolean; slot: Slot; reason: "nothing_free" | "nothing_fits" | "pinned" };

function changesBetween(before: Look, after: Look): Change[] {
  const kept = new Set(before.map((w) => w.itemId));
  return before
    .filter((w) => !after.some((n) => n.itemId === w.itemId))
    .map((w) => ({
      slot: w.slot,
      from: w.itemId,
      to: after.find((n) => n.slot === w.slot && !kept.has(n.itemId))?.itemId ?? null,
    }));
}

/**
 * Replaces one garment and keeps everything else. Only when no single replacement is allowed does it look for the
 * smallest number of further changes. The pinned garment never moves, and no new layer appears.
 */
export function repair(input: SearchInput, look: Look, outItemId: string, preferredId?: string): RepairResult {
  const problem = buildProblem(input);
  const outIndex = look.findIndex((w) => w.itemId === outItemId);
  if (outIndex < 0) throw new Error("The garment to replace is not part of the look");
  const { slot } = look[outIndex];
  if (problem.pinned?.id === outItemId) return { kind: "none", proven: true, slot, reason: "pinned" };

  const { byId, scorer, pools, pairs } = problem;
  const worn = new Set(look.map((w) => w.slot));
  const required = new Set<Slot>(templateOf(worn));
  // With shirt and pullover, either one may stay out. checkLook makes sure that one of them remains.
  if (worn.has("mid") && !worn.has("dress")) required.delete("top");
  const ok = (candidate: Look) =>
    checkLook(candidate, { garments: byId, restrictions: input.restrictions, pairs, pinnedId: problem.pinned?.id }).length === 0;

  /** Replacements per position; null means "leave this optional layer out". */
  const optionsAt = (index: number): (string | null)[] => {
    const at = look[index];
    const free = (pools.get(at.slot) ?? []).filter((g) => !look.some((w) => w.itemId === g.id)).map((g) => g.id);
    return required.has(at.slot) ? free : [...free, null];
  };
  const apply = (replacements: Map<number, string | null>): Look =>
    look.flatMap((w, i) => {
      if (!replacements.has(i)) return [w];
      const id = replacements.get(i)!;
      return id === null ? [] : [{ slot: w.slot, itemId: id }];
    });

  const singles = optionsAt(outIndex)
    .filter((id): id is string => id !== null)
    .map((id) => ({ id, next: apply(new Map([[outIndex, id]])) }))
    .filter(({ next }) => ok(next))
    .map(({ id, next }) => ({ id, next, score: scoreLook(scorer, next, byId) }))
    .sort((a, b) => b.score - a.score);
  const chosen = preferredId ? singles.find((s) => s.id === preferredId) : singles[0];
  if (chosen) {
    return { kind: "replace", look: chosen.next, changes: changesBetween(look, chosen.next), options: singles.map((s) => s.id) };
  }
  if (!preferredId && !required.has(slot)) {
    const without = apply(new Map([[outIndex, null]]));
    if (ok(without)) return { kind: "replace", look: without, changes: changesBetween(look, without), options: [] };
  }

  const budget: Budget = { left: input.budget ?? DEFAULT_BUDGET };
  const movable = look.map((_, i) => i).filter((i) => i !== outIndex && look[i].itemId !== problem.pinned?.id);
  for (let extra = 1; extra <= movable.length; extra++) {
    let best: State | null = null;
    for (const subset of subsets(movable, extra)) {
      const positions = [outIndex, ...subset];
      const fixed = look.filter((_, i) => !positions.includes(i));
      const walk = (depth: number, replacements: Map<number, string | null>): void => {
        if (depth === positions.length) {
          const next = apply(replacements);
          if (!ok(next)) return;
          const score = scoreLook(scorer, next, byId);
          if (!best || score > best.score) best = { look: next, score };
          return;
        }
        const options = depth === 0 && preferredId ? [preferredId] : optionsAt(positions[depth]);
        for (const id of options) {
          if (--budget.left <= 0) return;
          const clashes =
            id !== null &&
            (fixed.some((w) => pairs.forbids(w.itemId, id)) ||
              [...replacements.values()].some((other) => other !== null && pairs.forbids(other, id)));
          if (!clashes) walk(depth + 1, new Map(replacements).set(positions[depth], id));
        }
      };
      walk(0, new Map());
    }
    const found = best as State | null;
    if (found) return { kind: "preview", look: found.look, changes: changesBetween(look, found.look) };
    if (budget.left <= 0) break;
  }
  const nothingFree = (pools.get(slot) ?? []).every((g) => g.id === outItemId);
  return { kind: "none", proven: budget.left > 0, slot, reason: nothingFree ? "nothing_free" : "nothing_fits" };
}

function* subsets(values: number[], size: number, from = 0): Generator<number[]> {
  if (size === 0) {
    yield [];
    return;
  }
  for (let i = from; i <= values.length - size; i++) {
    for (const rest of subsets(values, size - 1, i + 1)) yield [values[i], ...rest];
  }
}
