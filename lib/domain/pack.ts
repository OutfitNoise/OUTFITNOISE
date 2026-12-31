import { blockOf, PairBook } from "@/lib/domain/rules";
import { createScorer, garmentWarmth, scoreLook } from "@/lib/domain/score";
import { itemIn, lookKey, slotOf, type Garment, type Look } from "@/lib/domain/types";
import { clashOf, isWornOnce, misfitOf, planWeek, repeatOf, type PlanDay } from "@/lib/domain/week";

/** Whoever can wash on the way wears a top again after so many days. */
export const WASHED_AFTER = 4;

/** Rough litres of a folded piece. An estimate, because nobody measures their clothes: thick ones need more room. */
export function litresOf(garment: Garment): number {
  const warmth = garmentWarmth(garment);
  switch (slotOf(garment)) {
    case "top": return 1 + warmth * 0.3;
    case "mid": return 2 + warmth * 0.5;
    case "outer": return 3 + warmth * 1.2;
    case "bottom": return 2 + warmth * 0.3;
    case "dress": return 1.5 + warmth * 0.3;
    case "shoes": return 5;
    case "accessory": return 0.5;
  }
}

const idsOf = (look: Look | null | undefined) => (look ?? []).map((w) => w.itemId);
/** What lies in the bag. The first look is worn on the way there, so it needs no room. */
export function litresIn(pieces: Iterable<string>, worn: Look | null | undefined, garments: ReadonlyMap<string, Garment>): number {
  const onBody = new Set(idsOf(worn));
  return [...pieces].reduce((sum, id) => sum + (onBody.has(id) || !garments.has(id) ? 0 : litresOf(garments.get(id)!)), 0);
}

/**
 * Whether a look by somebody else, here the AI, may join the journey: the bag has to hold what it adds, and a top only comes back
 * when no other one fits. `looks`: what is certain so far.
 */
export function clashInBag(days: PlanDay[], looks: ReadonlyMap<string, Look>, day: PlanDay, look: Look, { litres, taken }: { litres: number; taken: Iterable<string> }): ReturnType<typeof clashOf> | "bag" {
  const garments = new Map(day.search.garments.map((g) => [g.id, g]));
  const packed = (all: (Look | null | undefined)[]) => new Set([...taken, ...all.flatMap(idsOf)]);
  const [now, then] = [new Map(looks), new Map(looks).set(day.day, look)].map((map) => days.map((d) => d.kept ?? map.get(d.day)));
  const [before, room] = [now, then].map((all) => litresIn(packed(all), all[0], garments));
  if (room > litres && room > before) return "bag";
  const clash = clashOf(days, looks, day, look);
  if (clash !== "top") return clash;
  const along = packed(then);
  return day.search.garments.some((g) => isWornOnce(g) && !along.has(g.id) && !blockOf(g, day.search.restrictions) && room + litresOf(g) <= litres) ? "top" : null;
}

export type Packing = {
  looks: Map<string, Look | null>;
  /** Everything that comes along, also what is worn on the first day. */
  pieces: Set<string>;
  litres: number;
};
type PackInput = {
  /** The days of the journey in their order. */
  days: PlanDay[];
  /** Looks of the days before it. Their tops are not fresh any more. */
  before?: PlanDay[];
  litres: number;
  /** Pieces that come along in any case, because the person said so or has packed them already. */
  taken?: Iterable<string>;
  /** Milliseconds. After that the bag stays as full as it is. */
  patience?: number;
};

/** What a day is worth less, in points of `scoreLook`, when it brings something back or does not suit the weather. */
const [SAME_LOOK, SAME_TOP, NEXT_DAY, WRONG_WEATHER] = [3, 1.5, 0.4, 4];

/**
 * Few pieces for many looks. It plans every day from the whole wardrobe first. While the bag is too full, it leaves out the piece
 * whose absence costs the looks the least per litre, and plans the days that had it anew from what is left. A day never loses its
 * look for that. Looks that are kept stay complete.
 */
export function pack({ days, before = [], litres, taken = [], patience = 1_500 }: PackInput): Packing {
  const until = performance.now() + patience;
  /** Asked before every single plan, because one round has as many plans as the bag has pieces. */
  const isLate = () => performance.now() >= until;
  const first = days[0].day;
  const garments = new Map(days[0].search.garments.map((g) => [g.id, g]));
  const byDay = new Map(days.map((d) => [d.day, d]));
  const must = new Set([...taken, ...days.flatMap((d) => [...idsOf(d.kept), ...(d.search.pinnedId ? [d.search.pinnedId] : [])])].filter((id) => garments.has(id)));
  const again = (all: { day: string; look: Look | null }[], day: string) => repeatOf(all, day, garments, byDay.get(day)!.washedAfter)?.what;
  const scorers = new Map(days.map(({ day, search: s }) => [day, createScorer({ needs: s.needs, taste: s.taste, history: s.history, pairs: new PairBook(s.restrictions.pairs) })]));

  /** The same look is looked at in many rounds, and the weather check has to search for a better one. */
  const known = new Map<string, number>();
  const worthOf = (day: string, look: Look): number => {
    const key = `${day} ${lookKey(look)}`;
    let value = known.get(key);
    if (value === undefined) known.set(key, value = scoreLook(scorers.get(day)!, look, garments) - (misfitOf(byDay.get(day)!.search, look) ? WRONG_WEATHER : 0));
    return value;
  };
  const worth = (looks: Map<string, Look | null>): number => {
    const all = [...before.map((d) => ({ day: d.day, look: d.kept })), ...days.map((d) => ({ day: d.day, look: looks.get(d.day) ?? null }))];
    return days.reduce((sum, { day }, i) => {
      const look = looks.get(day);
      if (!look) return sum;
      const what = again(all, day);
      // As in the plan of a week, trousers and pullovers change from day to day when there is room for a second one.
      const eve = i > 0 ? looks.get(days[i - 1].day) ?? [] : [];
      const same = (["bottom", "mid"] as const).filter((slot) => itemIn(look, slot) && itemIn(look, slot) === itemIn(eve, slot)).length;
      return sum + worthOf(day, look) - (what === "look" ? SAME_LOOK : what === "top" ? SAME_TOP : 0) - same * NEXT_DAY;
    }, 0);
  };
  const piecesOf = (looks: Map<string, Look | null>) => new Set([...must, ...[...looks.values()].flatMap(idsOf)]);
  const roomFor = (looks: Map<string, Look | null>, pieces: Set<string>) => litresIn(pieces, looks.get(first), garments);
  /** These days anew from these pieces. All others keep their look. */
  const plan = (looks: Map<string, Look | null>, pieces: ReadonlySet<string>, open: (day: string) => boolean) => {
    const planned = planWeek([...before, ...days.map((d): PlanDay => {
      const stays = d.kept ?? (open(d.day) ? null : looks.get(d.day) ?? null);
      return { ...d, kept: stays, search: stays ? d.search : { ...d.search, garments: d.search.garments.filter((g) => pieces.has(g.id)) } };
    })]);
    return new Map(days.map((d) => [d.day, planned.get(d.day) ?? null]));
  };

  const start = planWeek([...before, ...days]);
  let looks = new Map(days.map((d) => [d.day, start.get(d.day) ?? null]));
  let pieces = piecesOf(looks);
  let room = roomFor(looks, pieces);
  const wished = [...pieces];
  const take = (next: Map<string, Look | null>) => { looks = next; pieces = piecesOf(next); room = roomFor(next, pieces); };

  const loses = (next: Map<string, Look | null>) => days.some(({ day }) => looks.get(day) && !next.get(day));
  /** Step by step, days were planned around looks that are gone by now. The same pieces often give better ones. */
  const refresh = () => {
    const next = plan(looks, pieces, () => true);
    if (!loses(next) && roomFor(next, piecesOf(next)) <= Math.max(room, litres) && worth(next) > worth(looks)) take(next);
  };

  /** What it costs to leave a piece out hardly falls while the bag empties, so the last known price says whom to ask first. */
  const prices = new Map<string, number>();
  const priceOf = (id: string) => prices.get(id) ?? -Infinity;
  while (room > litres && !isLate()) {
    const value = worth(looks);
    let best: { looks: Map<string, Look | null>; price: number } | null = null;
    for (const id of [...pieces].filter((id) => !must.has(id)).sort((a, b) => priceOf(a) - priceOf(b))) {
      if (isLate() || (best && best.price <= priceOf(id))) break;
      const next = plan(looks, new Set([...pieces].filter((other) => other !== id)), (day) => idsOf(looks.get(day)).includes(id));
      const saved = room - roomFor(next, piecesOf(next));
      const price = loses(next) || saved < 0.01 ? Infinity : (value - worth(next)) / saved;
      prices.set(id, price);
      if (price < (best?.price ?? Infinity)) best = { looks: next, price };
    }
    if (best) take(best.looks);
    // What was impossible before may be possible now. Only when nothing is, the bag stays too full.
    else if ([...prices.values()].includes(Infinity) && prices.size > pieces.size) prices.clear();
    else break;
  }

  refresh();
  /** The last piece that left may have been large. What fits into its place helps the days that repeat something. */
  while (room < litres && !isLate()) {
    const all = [...before.map((d) => ({ day: d.day, look: d.kept })), ...days.map((d) => ({ day: d.day, look: looks.get(d.day) ?? null }))];
    const weak = days.filter((d) => !d.kept && (!looks.get(d.day) || again(all, d.day) || misfitOf(d.search, looks.get(d.day)!)));
    const value = worth(looks);
    let best: { looks: Map<string, Look | null>; gain: number } | null = null;
    for (const id of wished) for (const { day } of weak) {
      if (pieces.has(id) || room + litresOf(garments.get(id)!) > litres || isLate()) continue;
      const next = plan(looks, new Set([...pieces, id]), (open) => open === day);
      const gain = (worth(next) - value) / litresOf(garments.get(id)!);
      if (gain > Math.max(0.05, best?.gain ?? 0) && roomFor(next, piecesOf(next)) <= litres) best = { looks: next, gain };
    }
    if (!best) break;
    take(best.looks);
  }
  refresh();
  return { looks, pieces, litres: room };
}
