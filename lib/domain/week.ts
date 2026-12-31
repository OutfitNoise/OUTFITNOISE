import { addDays, daysBetween, type DayNeeds } from "@/lib/domain/day";
import { blockOf, lookDistance } from "@/lib/domain/rules";
import { lookWarmth } from "@/lib/domain/score";
import { bestLook, type SearchInput } from "@/lib/domain/search";
import { itemIn, slotOf, type Garment, type Look } from "@/lib/domain/types";

/** One day of a plan. The days need not follow each other, so a journey or a day far ahead can use the same rules. */
export type PlanDay = {
  day: string;
  /** Wardrobe, occasion, weather and taste of this day. */
  search: SearchInput;
  /** The look that stays, or null when the app has to find one. */
  kept: Look | null;
  /** The look the app planned before. The person asked for another one, so it only returns when nothing else is left. */
  before?: Look | null;
  /** Whoever washes on a journey wears a top again after so many days. */
  washedAfter?: number;
};

/** What touches the skin is worn once. Pullovers, trousers, shoes and jackets may come back. */
export const isWornOnce = (g: Garment) => slotOf(g) === "top" || slotOf(g) === "dress";

/**
 * The garment as this day sees it: the nearest day with it counts, whether it lies before or after. The day next to it counts like
 * the same day, because a plan can still choose other shoes, while in the morning it only matters what was worn yesterday.
 */
function seenFrom(day: string, g: Garment, plannedOn: string[]): Garment {
  if (plannedOn.length === 0) return g;
  const apart = plannedOn.map((other) => Math.abs(daysBetween(other, day)) - 1);
  if (g.lastWornOn && g.lastWornOn <= day) apart.push(daysBetween(g.lastWornOn, day));
  return { ...g, lastWornOn: addDays(day, -Math.min(...apart)) };
}

/**
 * One look per day, as different as the wardrobe allows. At first no top or dress comes twice, then no look, and only when there
 * is no other way a look returns. A day stays empty when nothing at all can be worn on it.
 */
export function planWeek(days: PlanDay[]): Map<string, Look | null> {
  const looks = new Map(days.map((d) => [d.day, d.kept]));
  // Whoever has the least choice goes first: the days with a pinned piece, then the most formal ones.
  const order = days.filter((d) => !d.kept).sort((a, b) =>
    Number(!!b.search.pinnedId) - Number(!!a.search.pinnedId) || b.search.needs.formality - a.search.needs.formality || a.day.localeCompare(b.day));
  for (const { day, search, before, washedAfter = Infinity } of order) {
    const plannedOn = new Map<string, string[]>();
    const taken: Look[] = [];
    for (const other of days) {
      if (other.day === day) continue;
      const look = looks.get(other.day);
      if (look) taken.push(look);
      // A pinned shirt already belongs to its day, even while that day has no look yet.
      const ids = look?.map((w) => w.itemId) ?? (other.search.pinnedId ? [other.search.pinnedId] : []);
      for (const id of ids) plannedOn.set(id, [...plannedOn.get(id) ?? [], other.day]);
    }
    const rested = search.garments.map((g) => seenFrom(day, g, plannedOn.get(g.id) ?? []));
    const isFresh = (g: Garment) => !isWornOnce(g) || g.id === search.pinnedId
      || (plannedOn.get(g.id) ?? []).every((other) => Math.abs(daysBetween(other, day)) >= washedAfter);
    const find = (garments: Garment[], avoid: Look[]) => bestLook({ ...search, garments }, avoid);
    const steps: [(g: Garment) => boolean, Look[]][] = [[isFresh, taken], [() => true, taken], [() => true, []]];
    for (const [allowed, avoid] of steps) {
      const garments = rested.filter(allowed);
      const another = before && find(garments, [...avoid, before]);
      const others = another ? [...avoid, before] : avoid;
      const look = another || find(garments, avoid);
      if (!look) continue;
      const suits = (l: Look | null) => (l && !misfitOf(search, l) ? l : null);
      /** The same day with one jacket after the other. The trousers and the shoes under it still change. */
      const withOtherJacket = (left: Garment[], tried: Look): Look | null => {
        const jacket = itemIn(tried, "outer");
        const rest = left.filter((g) => g.id !== jacket);
        const next = jacket ? find(rest, others) : null;
        return next && (suits(next) ?? withOtherJacket(rest, next));
      };
      // Warm and dry counts more than variety: the only winter coat is worn every day, and in the end everything may return.
      looks.set(day, suits(look) ?? withOtherJacket(garments, look) ?? suits(find(search.garments.filter(allowed), others)) ?? look);
      break;
    }
  }
  return looks;
}

type Shared = "look" | "top";
/** What two days have in common although a week should show it once: the whole look, or only the top or the dress. */
export function sharedBy(a: Look, b: Look, garments: ReadonlyMap<string, Garment>): Shared | null {
  if (lookDistance(a, b) === 0) return "look";
  return a.some((w) => b.some((o) => o.itemId === w.itemId) && isWornOnce(garments.get(w.itemId)!)) ? "top" : null;
}

/** What an earlier day already has. A washed top is no repetition, the same whole look is. */
export function repeatOf(days: { day: string; look: Look | null }[], day: string, garments: ReadonlyMap<string, Garment>, washedAfter = Infinity): { day: string; what: Shared } | null {
  const look = days.find((d) => d.day === day)?.look;
  if (!look) return null;
  const earlier = days.flatMap((d) => (d.look && d.day < day ? [{ day: d.day, what: sharedBy(d.look, look, garments) }] : []))
    .filter((d) => d.what === "look" || daysBetween(d.day, day) < washedAfter);
  return (["look", "top"] as const).flatMap((what) => earlier.filter((d) => d.what === what).slice(0, 1).map(({ day }) => ({ day, what })))[0] ?? null;
}

/**
 * Whether a look by somebody else, here the AI, may join a plan. The same rules as in `planWeek`: a pinned piece belongs to its day,
 * and tops only come back when they are washed or when there are fewer of them than days.
 */
export function clashOf(days: PlanDay[], looks: ReadonlyMap<string, Look>, { day, search, before, washedAfter = Infinity }: PlanDay, look: Look): Shared | "before" | null {
  if (before && lookDistance(before, look) === 0) return "before";
  const garments = new Map(search.garments.map((g) => [g.id, g]));
  const once = (ids: (string | null | undefined)[]) => ids.filter((id) => id && garments.has(id) && isWornOnce(garments.get(id)!));
  const others = days.filter((d) => d.day !== day).map((d) => ({ day: d.day, look: d.kept ?? looks.get(d.day), pinnedId: d.search.pinnedId }));
  if (others.some((d) => d.look && sharedBy(d.look, look, garments) === "look")) return "look";
  const taken = new Set(others.filter((d) => Math.abs(daysBetween(d.day, day)) < washedAfter).flatMap((d) => once([d.pinnedId, ...(d.look ?? []).map((w) => w.itemId)])));
  if (!once(look.map((w) => w.itemId)).some((id) => taken.has(id!) && id !== search.pinnedId)) return null;
  const free = new Set(days.flatMap((d) => d.search.garments.filter((g) => isWornOnce(g) && !blockOf(g, d.search.restrictions)).map((g) => g.id)));
  return free.size < days.length ? null : "top";
}

export type Misfit = "rain" | "cold" | "warm";
/** From about ten degrees too cold or too warm on. Smaller differences are a matter of taste. */
const [TOO_COLD, TOO_WARM] = [3, 2.5];

/** What the weather has against a look. A value nobody knows never counts. */
function weatherAgainst(needs: DayNeeds, look: Look, garments: ReadonlyMap<string, Garment>): Misfit | null {
  const outer = garments.get(itemIn(look, "outer") ?? "");
  if (needs.wet && (!outer || outer.waterproof === false)) return "rain";
  const clothes = look.filter((w) => w.slot !== "shoes" && w.slot !== "accessory");
  if (needs.warmthOutside === null || needs.warmthInside === null || clothes.some((w) => garments.get(w.itemId)!.warmth === null)) return null;
  const { inside, outside } = lookWarmth(look, garments);
  if (needs.warmthOutside - inside - outside >= TOO_COLD) return "cold";
  return inside - needs.warmthInside - 1.5 >= TOO_WARM ? "warm" : null;
}

/**
 * Why a look does not suit the weather of its day. The forecast changes after a day was planned, but the look does not. There is
 * only something to say when the app would choose better now: a wardrobe without a rain jacket needs no hint every time it rains.
 */
export function misfitOf(search: SearchInput, look: Look): Misfit | null {
  const garments = new Map(search.garments.map((g) => [g.id, g]));
  const problem = weatherAgainst(search.needs, look, garments);
  const best = problem && bestLook(search);
  return best && weatherAgainst(search.needs, best, garments) !== problem ? problem : null;
}
