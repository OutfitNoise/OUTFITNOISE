import "server-only";
import { and, asc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { formatterFor } from "@/i18n/format";
import { translatorFor } from "@/i18n/translator";
import { dayPlans, items, tripItems, trips, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { addDays, daysBetween, WEEK_DAYS, type OccasionId } from "@/lib/domain/day";
import { pack, WASHED_AFTER } from "@/lib/domain/pack";
import { BAGS, daysOf, hasForecast, MAX_DAYS_AHEAD, MAX_TRIP_DAYS, phaseOf, type BagId, type Stay, type TripPhase, type TripWeather } from "@/lib/domain/trip";
import type { Look } from "@/lib/domain/types";
import type { PlanDay } from "@/lib/domain/week";
import { forgetDays, lockPlans, type Failure } from "@/lib/server/day-commands";
import { loadDays, type DayContext, type Trip } from "@/lib/server/day-context";
import { withWeather } from "@/lib/server/day-page";
import { pieceView, setLook, type PieceView } from "@/lib/server/day-view";
import { getProfile, localDay } from "@/lib/server/profile";
import { loadWardrobe } from "@/lib/server/wardrobe";
import { fetchTripWeather } from "@/lib/server/weather";
import type { Entry } from "@/lib/server/trip-view";
import { answer, fill, isUndecided, loadWeek, nameIn, pageOf, plannedText, planOpenDays, writeDay, type WeekAnswer, type WeekView } from "@/lib/server/week";

const [MAX_TRIPS, MAX_ENTRIES] = [50, 150];
/** Tops of the days right before the journey are not fresh any more. */
const DAYS_BEFORE = 3;

export type TripInput = {
  place: { name: string; latitude: number; longitude: number };
  firstDay: string; lastDay: string; bag: BagId; washes: boolean; occasion: OccasionId;
};
export type TripSummary = Stay & { id: string; place: string; phase: TripPhase; /** Days until it starts. */ inDays: number; entries: number; packed: number };

export async function findTrip(tx: Tx, id: string): Promise<Trip | null> {
  const [trip] = await tx.select().from(trips).where(eq(trips.id, id));
  return trip ?? null;
}

async function clock(tx: Tx, userId: string) {
  const profile = await getProfile(tx, userId);
  return { profile, today: localDay(profile.timezone), t: translatorFor(resolveLocale({ saved: profile.locale })), format: formatterFor(profile) };
}

/** All journeys: the next one first, those that are over at the end, the latest of them first. */
export async function loadTripList(tx: Tx, userId: string): Promise<{ trips: TripSummary[]; today: string }> {
  const { today } = await clock(tx, userId);
  const rows = await tx.select({
    id: trips.id, place: trips.place, firstDay: trips.firstDay, lastDay: trips.lastDay,
    entries: sql<number>`count(${tripItems.id})::int`, packed: sql<number>`(count(*) FILTER (WHERE ${tripItems.packed}))::int`,
  }).from(trips).leftJoin(tripItems, eq(tripItems.tripId, trips.id)).groupBy(trips.id).orderBy(asc(trips.firstDay));
  const all = rows.map((row) => ({ ...row, phase: phaseOf(row, today), inDays: daysBetween(today, row.firstDay) }));
  return { today, trips: [...all.filter((trip) => trip.phase !== "past"), ...all.filter((trip) => trip.phase === "past").reverse()] };
}

/** The journey as it is now. Null: there is none with this id for this person. */
export async function loadTripPage(userId: string, id: string): Promise<WeekView | null> {
  class Gone extends Error {}
  return withWeather(() => runAsUser(userId, async (tx) => {
    const trip = await findTrip(tx, id);
    if (!trip) throw new Gone();
    return pageOf(tx, userId, trip);
  })).catch((error) => { if (error instanceof Gone) return null; throw error; });
}

/** What speaks against these days, as a sentence. */
async function refusal(tx: Tx, userId: string, input: TripInput, before: Trip | null): Promise<Failure | null> {
  const { today, t, format } = await clock(tx, userId);
  const no = (text: string): Failure => ({ ok: false, text });
  if (before && phaseOf(before, today) === "past") return no(t("trips.error.over"));
  // A journey that has begun keeps its first day.
  const hasBegun = !!before && before.firstDay <= today;
  if (hasBegun ? input.firstDay !== before.firstDay : input.firstDay < today) return no(t(hasBegun ? "trips.error.begun" : "trips.error.past"));
  if (input.lastDay < input.firstDay || input.lastDay < today) return no(t("trips.error.order"));
  if (daysBetween(input.firstDay, input.lastDay) >= MAX_TRIP_DAYS) return no(t("trips.error.tooLong", { days: MAX_TRIP_DAYS }));
  if (daysBetween(today, input.lastDay) > MAX_DAYS_AHEAD) return no(t("trips.error.tooFar"));
  const [other] = await tx.select().from(trips)
    .where(and(lte(trips.firstDay, input.lastDay), gte(trips.lastDay, input.firstDay), before ? ne(trips.id, before.id) : undefined)).limit(1);
  if (other) return no(t("trips.error.overlap", { place: other.place, first: format.shortMonthDay(other.firstDay), last: format.shortMonthDay(other.lastDay) }));
  if (!before && await tx.$count(trips) >= MAX_TRIPS) return no(t("trips.error.tooMany"));
  return null;
}

/** The weather a person entered belongs to the place they were at. Looks the app found for home are found anew. */
const enterDays = (tx: Tx, userId: string, days: string[]) => tx.update(dayPlans).set({ manualWeather: null, updatedAt: new Date() })
  .where(and(eq(dayPlans.userId, userId), inArray(dayPlans.day, days), isNotNull(dayPlans.manualWeather)));

/** Days that no longer belong to a journey have no look from its bag any more. What is in the diary stays, and so does the look chosen for an event. */
async function leaveDays(tx: Tx, userId: string, days: string[], today: string): Promise<void> {
  const ahead = days.filter((day) => day >= today);
  if (ahead.length === 0) return;
  const worn = (await tx.select({ day: wearLog.wornOn }).from(wearLog).where(and(eq(wearLog.userId, userId), inArray(wearLog.wornOn, ahead)))).map((w) => w.day);
  const open = ahead.filter((day) => !worn.includes(day));
  if (open.length === 0) return;
  const mine = and(eq(dayPlans.userId, userId), inArray(dayPlans.day, open));
  const events = (await tx.select({ day: dayPlans.day }).from(dayPlans).where(and(mine, isNotNull(dayPlans.event)))).map((e) => e.day);
  // Past the week nobody can reach such a day without a journey or an event.
  const lost = open.filter((day) => daysBetween(today, day) >= WEEK_DAYS && !events.includes(day));
  await forgetDays(tx, userId, lost);
  await tx.update(dayPlans).set({ plannedLook: null, aiLooks: null, manualWeather: null, updatedAt: new Date() }).where(mine);
  await tx.update(dayPlans).set({ currentLook: null }).where(and(mine, isNull(dayPlans.event)));
}

/** Looks from somebody else, here the AI, that go into the bag as they are. */
export type Given = Map<string, { look: Look; title: string; reason: string }>;
/** A day before the bag is packed: the whole closet may come along. */
export const beforePacking = ({ search }: DayContext) => ({ ...search, restrictions: { ...search.restrictions, packed: undefined } });

/** What the person put on the list or has ticked off comes along, whatever the looks are. */
export const takenAnyway = (entries: Entry[]): string[] => entries.flatMap((e) => (e.itemId && (e.byHand || e.packed) ? [e.itemId] : []));

/** Looks of the days before the journey, for the tops that are worn then. */
async function daysBefore(tx: Tx, userId: string, trip: Stay): Promise<PlanDay[]> {
  const { profile, today } = await clock(tx, userId);
  const days = Array.from({ length: DAYS_BEFORE }, (_, i) => addDays(trip.firstDay, i - DAYS_BEFORE)).filter((day) => day >= today);
  return (await loadDays(tx, userId, profile, days)).flatMap((context) => {
    const kept = setLook(context)?.look;
    return kept ? [{ day: context.day, search: context.search, kept }] : [];
  });
}

/**
 * Finds a look for every day the person has not decided, and puts what these looks need on the packing list. What the person put
 * there or has ticked off stays. Only before the journey: later nothing can join the bag.
 */
export async function packBag(tx: Tx, userId: string, trip: Trip, { again = false, given = new Map() }: { again?: boolean; given?: Given } = {}): Promise<{ planned: string[]; empty: string[] }> {
  const { week, entries } = await loadWeek(tx, userId, trip);
  const { looks, pieces } = pack({
    before: await daysBefore(tx, userId, trip), litres: BAGS[trip.bag],
    taken: takenAnyway(entries),
    days: week.map((d): PlanDay => ({
      day: d.context.day, search: beforePacking(d.context), washedAfter: trip.washes ? WASHED_AFTER : undefined,
      kept: isUndecided(d) ? given.get(d.context.day)?.look ?? null : d.look, before: again ? d.look : null,
    })),
  });
  const [planned, empty]: string[][] = [[], []];
  for (const { context } of week.filter(isUndecided)) {
    const [look, from] = [looks.get(context.day), given.get(context.day)];
    const itemIds = look?.map((w) => w.itemId) ?? null;
    (look ? planned : empty).push(context.day);
    await writeDay(tx, userId, context, { plannedLook: itemIds, aiLooks: from && itemIds ? [{ itemIds, title: from.title, reason: from.reason }] : null });
  }
  const gone = entries.filter((e) => e.itemId && !pieces.has(e.itemId)).map((e) => e.id);
  if (gone.length > 0) await tx.delete(tripItems).where(inArray(tripItems.id, gone));
  const fresh = [...pieces].filter((id) => !entries.some((e) => e.itemId === id));
  if (fresh.length > 0) await tx.insert(tripItems).values(fresh.map((itemId) => ({ userId, tripId: trip.id, itemId })));
  await tx.update(trips).set({ settled: hasForecast(trip.weather, trip), updatedAt: new Date() }).where(eq(trips.id, trip.id));
  return { planned, empty };
}

const roundPlace = ({ latitude, longitude }: TripInput["place"]) => ({ latitude: Math.round(latitude * 100) / 100, longitude: Math.round(longitude * 100) / 100 });
const valuesOf = ({ place, ...rest }: TripInput) => ({ ...rest, place: place.name, ...roundPlace(place) });

/** Underwear and socks for so many days. Somebody who washes needs enough until the next washing day. */
const freshFor = (trip: Trip) => Math.min(daysOf(trip).length, trip.washes ? WASHED_AFTER + 1 : Infinity);
const PER_DAY = ["trips.usual.underwear", "trips.usual.socks"] as const;
const ONCE = ["trips.usual.sleepwear", "trips.usual.washBag", "trips.usual.charger"] as const;

export type Saved = { ok: true; id: string } | Failure;
/** The weather is asked for between two transactions, so that no lock waits for a service somewhere else. */
export async function createTrip(userId: string, input: TripInput): Promise<Saved> {
  const values = valuesOf(input);
  const { today, refused } = await runAsUser(userId, async (tx) => ({ ...await clock(tx, userId), refused: await refusal(tx, userId, input, null) }));
  if (refused) return refused;
  const weather = await fetchTripWeather(values, today, null);
  return runAsUser(userId, async (tx) => {
    await lockPlans(tx, userId);
    const late = await refusal(tx, userId, input, null);
    if (late) return late;
    const { t } = await clock(tx, userId);
    const [trip] = await tx.insert(trips).values({ userId, ...values, weather, weatherAt: new Date() }).returning();
    await enterDays(tx, userId, daysOf(trip));
    const usual = [...PER_DAY.map((what) => [what, freshFor(trip)] as const), ...ONCE.map((what) => [what, 1] as const)];
    for (const [what, count] of usual) await tx.insert(tripItems).values({ userId, tripId: trip.id, label: t(what), count });
    await packBag(tx, userId, trip);
    return { ok: true, id: trip.id };
  });
}

export async function updateTrip(userId: string, id: string, input: TripInput): Promise<Saved> {
  const values = valuesOf(input);
  const before = await runAsUser(userId, async (tx) => {
    const [trip, { today, t }] = [await findTrip(tx, id), await clock(tx, userId)];
    return { trip, today, refused: trip ? await refusal(tx, userId, input, trip) : { ok: false as const, text: t("week.error.gone") } };
  });
  const { trip, today, refused } = before;
  if (!trip || refused) return refused!;
  const isElsewhere = trip.latitude !== values.latitude || trip.longitude !== values.longitude;
  const isMoved = isElsewhere || trip.firstDay !== values.firstDay || trip.lastDay !== values.lastDay;
  const weather: TripWeather | null = isMoved ? await fetchTripWeather(values, today, isElsewhere ? null : trip.weather) : null;
  return runAsUser(userId, async (tx) => {
    await lockPlans(tx, userId);
    const [current, { t }] = [await findTrip(tx, id), await clock(tx, userId)];
    const late = current ? await refusal(tx, userId, input, current) : { ok: false as const, text: t("week.error.gone") };
    if (!current || late) return late!;
    const [now] = await tx.update(trips).set({ ...values, ...(isMoved && { weather, weatherAt: new Date(), settled: false }), updatedAt: new Date() }).where(eq(trips.id, id)).returning();
    const [old, days] = [daysOf(current), daysOf(now)];
    await leaveDays(tx, userId, old.filter((day) => !days.includes(day)), today);
    await enterDays(tx, userId, isElsewhere ? days : days.filter((day) => !old.includes(day)));
    if (phaseOf(now, today) !== "ahead") { await planOpenDays(tx, userId, false, now); return { ok: true, id }; }
    // A number the person has changed or ticked off stays.
    await tx.update(tripItems).set({ count: freshFor(now) }).where(and(
      eq(tripItems.tripId, id), inArray(tripItems.label, PER_DAY.map((what) => t(what))), eq(tripItems.count, freshFor(current)), eq(tripItems.byHand, false), eq(tripItems.packed, false)));
    await packBag(tx, userId, now);
    return { ok: true, id };
  });
}

export async function deleteTrip(tx: Tx, userId: string, id: string): Promise<void> {
  await lockPlans(tx, userId);
  const trip = await findTrip(tx, id);
  if (!trip) return;
  const { today } = await clock(tx, userId);
  await leaveDays(tx, userId, daysOf(trip), today);
  await tx.delete(trips).where(eq(trips.id, id));
}

/** Runs a change of a journey. Null: there is no such journey any more. */
export async function onTrip(tx: Tx, userId: string, id: string, work: (trip: Trip) => Promise<WeekAnswer>): Promise<WeekAnswer | null> {
  await lockPlans(tx, userId);
  const trip = await findTrip(tx, id);
  return trip && work(trip);
}

/** Before the journey the whole bag is packed anew. During it the days get looks from what is there. */
export async function planTrip(tx: Tx, userId: string, trip: Trip, again: boolean): Promise<WeekAnswer> {
  const loaded = await loadWeek(tx, userId, trip);
  const { t } = loaded.week[0].context;
  const phase = phaseOf(trip, loaded.today);
  if (phase === "past") return answer(tx, userId, trip, false, t("trips.error.over"));
  if (phase === "now") return planOpenDays(tx, userId, again, trip);
  const { planned, empty } = await packBag(tx, userId, trip, { again });
  return answer(tx, userId, await findTrip(tx, trip.id), planned.length > 0 || empty.length === 0, plannedText(t, planned.length, empty, nameIn(loaded.week[0], trip)));
}

/** The forecast has arrived, but the bag stays as it is. */
export async function keepBag(tx: Tx, userId: string, trip: Trip): Promise<WeekAnswer> {
  await tx.update(trips).set({ settled: true }).where(eq(trips.id, trip.id));
  return answer(tx, userId, await findTrip(tx, trip.id), true, null);
}

export type EntryChange = { packed?: boolean; count?: number };
export async function changeEntry(tx: Tx, tripId: string, entryId: string, change: EntryChange): Promise<void> {
  await tx.update(tripItems).set(change).where(and(eq(tripItems.id, entryId), eq(tripItems.tripId, tripId)));
}

const isFull = async (tx: Tx, trip: Trip, more: number) => await tx.$count(tripItems, eq(tripItems.tripId, trip.id)) + more > MAX_ENTRIES;
const tooMany = async (tx: Tx, userId: string, trip: Trip) => answer(tx, userId, trip, false, (await clock(tx, userId)).t("trips.error.tooManyEntries", { count: MAX_ENTRIES }));

export async function addOwnEntry(tx: Tx, userId: string, trip: Trip, entry: { label: string; count: number }): Promise<WeekAnswer> {
  if (await isFull(tx, trip, 1)) return tooMany(tx, userId, trip);
  await tx.insert(tripItems).values({ userId, tripId: trip.id, ...entry, byHand: true });
  return answer(tx, userId, trip, true, null);
}

/** Pieces the person wants to have with them. The app may use them from now on and never takes them off the list. */
export async function addPieces(tx: Tx, userId: string, trip: Trip, itemIds: string[]): Promise<WeekAnswer> {
  const mine = await tx.select({ id: items.id }).from(items).where(inArray(items.id, itemIds));
  if (await isFull(tx, trip, mine.length)) return tooMany(tx, userId, trip);
  if (mine.length > 0) {
    await tx.insert(tripItems).values(mine.map(({ id }) => ({ userId, tripId: trip.id, itemId: id, byHand: true })))
      .onConflictDoUpdate({ target: [tripItems.tripId, tripItems.itemId], set: { byHand: true } });
  }
  return answer(tx, userId, trip, true, null);
}

/** What could still come along, without what never does. Pieces in the laundry are clean until then. */
export async function closetFor(tx: Tx, userId: string, tripId: string): Promise<PieceView[]> {
  const { t } = await clock(tx, userId);
  const packed = new Set((await tx.select({ id: tripItems.itemId }).from(tripItems).where(eq(tripItems.tripId, tripId))).map((e) => e.id));
  return (await loadWardrobe(tx)).filter((g) => !g.neverWear && !packed.has(g.id)).map((g) => pieceView(t, g));
}

/** Takes something off the list. Looks of the app that needed it are found anew from what is left. A look the person chose stays and says what is missing. */
export async function removeEntry(tx: Tx, userId: string, trip: Trip, entryId: string): Promise<WeekAnswer> {
  const [entry] = await tx.delete(tripItems).where(and(eq(tripItems.id, entryId), eq(tripItems.tripId, trip.id))).returning();
  if (!entry?.itemId) return answer(tx, userId, trip, true, null);
  const { week } = await loadWeek(tx, userId, trip);
  const needed = week.filter((d) => d.state === "planned" && d.look?.some((w) => w.itemId === entry.itemId));
  if (needed.length === 0) return answer(tx, userId, trip, true, null);
  const { planned, empty } = await fill(tx, userId, week, (d) => needed.includes(d));
  return answer(tx, userId, trip, empty.length === 0, plannedText(week[0].context.t, planned.length, empty, nameIn(week[0], trip)));
}
