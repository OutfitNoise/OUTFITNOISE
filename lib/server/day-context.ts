import "server-only";
import { and, eq, gt, gte, inArray, isNotNull, lte, or, sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { formatterFor } from "@/i18n/format";
import { translatorFor } from "@/i18n/translator";
import type { T } from "@/i18n/types";
import { dailyExclusions, dayPlans, itemPairs, learnedPreferences, tripItems, trips } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { addDays, daysBetween, isOccasion, planDay, WEEK_DAYS, weekdayOf, type DayNeeds, type IsoDay, type OccasionId } from "@/lib/domain/day";
import { canReturn, RESERVED_DAYS, type Place, type Reserved } from "@/lib/domain/events";
import { trusted } from "@/lib/domain/learned";
import { PairBook } from "@/lib/domain/rules";
import type { SearchInput } from "@/lib/domain/search";
import { likesAndDislikes } from "@/lib/domain/style-profile";
import { daysOf } from "@/lib/domain/trip";
import { dayWeather, manualDayWeather, type DayWeather } from "@/lib/domain/weather";
import { getProfile, localDay, type Profile } from "@/lib/server/profile";
import { loadWardrobe, type WardrobeItem } from "@/lib/server/wardrobe";
import { storedForecast } from "@/lib/server/weather";

/** The words stay right when a page is open over midnight. Every other day of the week or of a journey, and every event, goes by its date. */
export type DayChoice = "today" | "tomorrow" | IsoDay;
export type WeatherSource = { kind: "manual" } | { kind: "forecast"; fetchedAt: string; place: string | null }
  | { kind: "last_year"; /** So far ahead there is no forecast: the same day a year ago. */ place: string } | { kind: "none" };
export type Trip = typeof trips.$inferSelect;

export type AiLook = { itemIds: string[]; title: string; reason: string };

export type DayContext = {
  /** In the language of the profile. */
  t: T;
  degrees: (celsius: number) => number;
  day: string;
  profile: Profile;
  /** The closet as it is on this day: for an event some days ahead, everything is clean and back by then. */
  wardrobe: WardrobeItem[];
  byId: Map<string, WardrobeItem>;
  /** What is in the laundry or lent out right now, whatever the day. */
  away: ReadonlyMap<string, Place>;
  /** Events after this day whose looks are chosen. */
  reserved: Reserved[];
  plan: {
    occasion: OccasionId; /** Null: nobody chose one for this day, it has the usual one. */ ownOccasion: OccasionId | null;
    eveningOccasion: OccasionId | null; note: string; /** The name of the event on this day. */ event: string | null; pinnedId: string | null;
    /** The choice of the person. */ currentLook: string[] | null; /** The proposal of the app from planning the week. */ plannedLook: string[] | null;
    /** Null: the provider has not been asked for this day and occasion. */ aiLooks: AiLook[] | null; manual: boolean;
  };
  /** The journey this day belongs to. Then the weather is the one at the destination, and only what is on the packing list can be worn. */
  trip: Trip | null;
  /** Where the person is on this day. */
  latitude: number | null;
  needs: DayNeeds;
  weather: DayWeather | null;
  weatherSource: WeatherSource;
  pairs: PairBook;
  search: SearchInput;
};

type PlanRow = typeof dayPlans.$inferSelect;
type Facts = Awaited<ReturnType<typeof loadFacts>>;

/** What is the same for every day. */
async function loadFacts(tx: Tx, userId: string, profile: Profile) {
  // One connection runs one query at a time, so there is nothing to gain from Promise.all here.
  const wardrobe = await loadWardrobe(tx);
  const pairFacts = await tx.select({ itemA: itemPairs.itemA, itemB: itemPairs.itemB, relation: itemPairs.relation }).from(itemPairs);
  const learnedRows = await tx.select().from(learnedPreferences).where(eq(learnedPreferences.muted, false));
  const history = await tx.execute<{ combo_key: string; days: number; verdict: -1 | 1 | null }>(sql`
    SELECT o.combo_key, (SELECT count(*)::int FROM app.wear_log l WHERE l.outfit_id = o.id) AS days, f.verdict
    FROM app.outfits o LEFT JOIN app.outfit_feedback f ON f.outfit_id = o.id`);
  const returned = wardrobe.map((g) => (g.availability === "available" ? g : { ...g, availability: "available" as const }));
  const located = profile.latitude !== null && profile.longitude !== null;
  return {
    profile, today: localDay(profile.timezone), now: { wardrobe, byId: new Map(wardrobe.map((g) => [g.id, g])) }, later: { wardrobe: returned, byId: new Map(returned.map((g) => [g.id, g])) },
    away: new Map(wardrobe.flatMap((g) => (g.availability === "available" ? [] : [[g.id, g.availability] as const]))), pairFacts, pairs: new PairBook(pairFacts),
    learned: new Map(learnedRows.map((r) => [r.key, trusted(r)])),
    wornCombos: new Map(history.rows.filter((r) => r.days > 0).map((r) => [r.combo_key, r.days])),
    verdicts: new Map(history.rows.flatMap((r) => (r.verdict ? [[r.combo_key, r.verdict] as const] : []))),
    forecast: located ? await storedForecast(tx, userId, { latitude: profile.latitude!, longitude: profile.longitude! }) : null,
    t: translatorFor(resolveLocale({ saved: profile.locale })), degrees: formatterFor(profile).degrees,
  };
}

/** The occasion of a weekday at home without a word about it: from the usual week, and without one the default. */
export function usualOccasion(profile: Pick<Profile, "defaultOccasion" | "weekOccasions">, day: string): OccasionId {
  return [profile.weekOccasions[weekdayOf(day)] ?? "", profile.defaultOccasion].find(isOccasion) ?? "casual";
}

type OnTrip = { trip: Trip; /** Undefined: the list has no clothes yet, so there is nothing to stick to. */ packed?: ReadonlySet<string> };
type DayFacts = { plan?: PlanRow; excludedToday: Set<string>; onTrip?: OnTrip; reserved: Reserved[] };

/** The weather where the person is. The one at home says nothing about a journey, so without a better one there is none. */
function weatherOf({ profile, forecast }: Facts, day: string, { plan, onTrip }: DayFacts): { weather: DayWeather | null; source: WeatherSource } {
  if (plan?.manualWeather) return { weather: manualDayWeather(plan.manualWeather), source: { kind: "manual" } };
  const trip = onTrip?.trip;
  const known = trip ? trip.weather && { data: trip.weather, fetchedAt: trip.weather.fetchedAt, place: trip.place }
    : forecast && { data: forecast.data, fetchedAt: forecast.fetchedAt.toISOString(), place: profile.locationName };
  const weather = known && dayWeather(known.data, day);
  if (!weather) return { weather: null, source: { kind: "none" } };
  const guessedFrom = trip?.weather?.lastYearFrom;
  return { weather, source: trip && guessedFrom && day >= guessedFrom ? { kind: "last_year", place: trip.place } : { kind: "forecast", fetchedAt: known.fetchedAt, place: known.place } };
}

function contextOf(facts: Facts, day: string, dayFacts: DayFacts): DayContext {
  const { profile, learned } = facts;
  const { plan, excludedToday, onTrip } = dayFacts;
  const trip = onTrip?.trip ?? null;
  const { weather, source: weatherSource } = weatherOf(facts, day, dayFacts);

  const ownOccasion = plan?.occasion && isOccasion(plan.occasion) ? plan.occasion : null;
  const occasion = ownOccasion ?? (trip && isOccasion(trip.occasion) ? trip.occasion : usualOccasion(profile, day));
  const eveningOccasion = plan?.eveningOccasion && isOccasion(plan.eveningOccasion) ? plan.eveningOccasion : null;
  const needs = planDay({
    occasion, eveningOccasion, commute: profile.commute, weather, warmthOffset: (learned.get("warmth") ?? 0) * 2 + ({ cold: 0.8, warm: -0.8 }[String(profile.style.temperature)] ?? 0),
  });
  const pinnedId = plan?.pinnedItemId ?? null;
  const event = plan?.event ?? null;
  const { wardrobe, byId } = event && canReturn(facts.today, day) ? facts.later : facts.now;
  return {
    t: facts.t, degrees: facts.degrees, day, profile, wardrobe, byId, away: facts.away, reserved: dayFacts.reserved,
    plan: {
      occasion, ownOccasion, eveningOccasion, note: plan?.note ?? "", event, pinnedId,
      currentLook: plan?.currentLook ?? null, plannedLook: plan?.plannedLook ?? null, aiLooks: plan?.aiLooks ?? null, manual: !!plan?.manualWeather,
    },
    trip, latitude: trip ? trip.latitude : profile.latitude,
    needs, weather, weatherSource, pairs: facts.pairs,
    search: {
      garments: wardrobe,
      restrictions: { neverTerms: profile.neverTerms, excludedToday, pairs: facts.pairFacts, packed: onTrip?.packed },
      needs,
      taste: { contrast: profile.contrast, favoriteColors: profile.favoriteColors, styleTags: profile.styleTags, learned, marks: likesAndDislikes(profile.style) },
      history: { today: day, wornCombos: facts.wornCombos, verdicts: facts.verdicts },
      pinnedId,
    },
  };
}

const spanOf = (days: string[]) => [days.reduce((a, b) => (a < b ? a : b)), days.reduce((a, b) => (a > b ? a : b))] as const;

/** The journeys that touch these days, each with the garments on its packing list. */
async function loadTrips(tx: Tx, userId: string, days: string[]): Promise<OnTrip[]> {
  const [first, last] = spanOf(days);
  const found = await tx.select().from(trips).where(and(eq(trips.userId, userId), lte(trips.firstDay, last), gte(trips.lastDay, first)));
  if (found.length === 0) return [];
  const packed = await tx.select({ tripId: tripItems.tripId, id: tripItems.itemId }).from(tripItems)
    .where(and(eq(tripItems.userId, userId), inArray(tripItems.tripId, found.map((trip) => trip.id)), isNotNull(tripItems.itemId)));
  return found.map((trip) => {
    const ids = packed.flatMap((p) => (p.tripId === trip.id ? [p.id!] : []));
    return { trip, packed: ids.length > 0 ? new Set(ids) : undefined };
  });
}

/** Any days, each as it is planned. The wardrobe is only read once. */
export async function loadDays(tx: Tx, userId: string, profile: Profile, days: string[]): Promise<DayContext[]> {
  if (days.length === 0) return [];
  const facts = await loadFacts(tx, userId, profile);
  const [first, last] = spanOf(days);
  const isReserved = and(isNotNull(dayPlans.event), isNotNull(dayPlans.currentLook), gt(dayPlans.day, first), lte(dayPlans.day, addDays(last, RESERVED_DAYS)));
  const rows = await tx.select().from(dayPlans).where(and(eq(dayPlans.userId, userId), or(inArray(dayPlans.day, days), isReserved)));
  const reserved = rows.flatMap(({ event, day, currentLook }) => (event && currentLook ? [{ event, day, itemIds: currentLook }] : []));
  const excluded = await tx.select({ day: dailyExclusions.day, id: dailyExclusions.itemId }).from(dailyExclusions)
    .where(and(eq(dailyExclusions.userId, userId), inArray(dailyExclusions.day, days)));
  const journeys = await loadTrips(tx, userId, days);
  return days.map((day) => contextOf(facts, day, {
    reserved,
    plan: rows.find((r) => r.day === day), excludedToday: new Set(excluded.filter((e) => e.day === day).map((e) => e.id)),
    onTrip: journeys.find(({ trip }) => trip.firstDay <= day && day <= trip.lastDay),
  }));
}

export class DayOutside extends Error { override name = "DayOutside"; }
/** Everything a decision about one day needs, read in one transaction. Past the end of the week only events and the days of a journey can be planned. */
export async function loadDayContext(tx: Tx, userId: string, choice: DayChoice): Promise<DayContext> {
  const profile = await getProfile(tx, userId);
  const today = localDay(profile.timezone);
  const day = choice === "today" ? today : choice === "tomorrow" ? addDays(today, 1) : choice;
  const ahead = daysBetween(today, day);
  if (ahead < 0) throw new DayOutside();
  const [context] = await loadDays(tx, userId, profile, [day]);
  if (ahead >= WEEK_DAYS && !context.trip && !context.plan.event) throw new DayOutside();
  return context;
}

/** The next seven days, today first. */
export async function loadWeekContexts(tx: Tx, userId: string): Promise<DayContext[]> {
  const profile = await getProfile(tx, userId);
  const today = localDay(profile.timezone);
  return loadDays(tx, userId, profile, Array.from({ length: WEEK_DAYS }, (_, ahead) => addDays(today, ahead)));
}

/** Every day of a journey, also those that are over. */
export const loadTripContexts = async (tx: Tx, userId: string, trip: Pick<Trip, "firstDay" | "lastDay">): Promise<DayContext[]> =>
  loadDays(tx, userId, await getProfile(tx, userId), daysOf(trip));
