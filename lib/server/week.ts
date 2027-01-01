import "server-only";
import { and, eq, gte } from "drizzle-orm";
import { formatterFor, listOf } from "@/i18n/format";
import type { T } from "@/i18n/types";
import { dayPlans, profiles, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { daysBetween, occasionLabel, type OccasionId } from "@/lib/domain/day";
import { WASHED_AFTER } from "@/lib/domain/pack";
import type { Look } from "@/lib/domain/types";
import { planWeek, repeatOf, type PlanDay } from "@/lib/domain/week";
import { weatherLine } from "@/lib/domain/weather";
import { lockPlans } from "@/lib/server/day-commands";
import { loadTripContexts, loadWeekContexts, usualOccasion, type DayContext, type Trip } from "@/lib/server/day-context";
import { isByAi, weatherNeeds, withWeather } from "@/lib/server/day-page";
import { aiLooksOf, missingFrom, objection, pieceView, reservedText, setLook, weatherHint, type PieceView } from "@/lib/server/day-view";
import { localDay } from "@/lib/server/profile";
import { entriesOf, tripView, type Entry, type TripView } from "@/lib/server/trip-view";

/**
 * open: there is no look yet. planned: the app proposed it and may propose another one. fixed: the person chose, changed or
 * swapped it, so the app leaves it alone. worn: it is in the diary. past: a day of a journey that is over, without an entry in the diary.
 */
export type DayState = "open" | "planned" | "fixed" | "worn" | "past";
export type WeekDay = {
  day: string; /** Days from today. Negative: it is over. */ ahead: number; state: DayState; occasion: OccasionId; eveningOccasion: OccasionId | null; /** Own words about the day. */ note: string; /** The name of the event on this day. */ event: string | null;
  weatherLine: string | null; /** So far ahead a forecast is often wrong. */ mayChange: boolean;
  pieces: PieceView[]; /** What the AI calls the look. */ title: string | null;
  /** Something the person should look at, and what another day already has or an event soon needs. */
  problem: string | null; repeats: string | null;
  /** The journey the day belongs to. */
  trip: { id: string; place: string } | null;
};
export type WeekView = {
  days: WeekDay[]; itemCount: number; byAi: boolean; located: boolean;
  /** One occasion per weekday, Monday first. */
  usual: OccasionId[]; hasUsual: boolean;
  /** Only when the days are those of a journey: the journey and its packing list. */
  trip: TripView | null;
};
export type WeekAnswer = { ok: boolean; view: WeekView; text: string | null };

/** From this day on (0 is today) the page says that the weather may still change. */
const UNSURE_FROM = 5;

export type Planned = { context: DayContext; look: Look | null; state: DayState; title: string | null };
export type Week = { week: Planned[]; byAi: boolean; trip: Trip | null; /** The packing list. */ entries: Entry[]; today: string };
/** Whether the app may still choose a look for the day. */
export const isUndecided = (d: Planned) => d.state === "open" || d.state === "planned";
/**
 * The next seven days, or all days of a journey, each with the look it has: what is set, and with the AI in charge its first
 * idea, because "Today" shows it too.
 */
export async function loadWeek(tx: Tx, userId: string, trip: Trip | null = null): Promise<Week> {
  const contexts = trip ? await loadTripContexts(tx, userId, trip) : await loadWeekContexts(tx, userId);
  const today = localDay(contexts[0].profile.timezone);
  const byAi = await isByAi(tx, userId);
  const worn = new Set((await tx.select({ day: wearLog.wornOn }).from(wearLog).where(and(eq(wearLog.userId, userId), gte(wearLog.wornOn, contexts[0].day)))).map((w) => w.day));
  const week = contexts.map((context): Planned => {
    const ideas = aiLooksOf(context);
    const set = setLook(context);
    const look = set?.look ?? (byAi ? ideas[0]?.look : undefined) ?? null;
    const isOver = context.day < today && !worn.has(context.day);
    if (!look) return { context, look, state: isOver ? "past" : "open", title: null };
    const ids = JSON.stringify(look.map((w) => w.itemId).sort());
    const idea = set?.role === "current" ? undefined : ideas.find((i) => JSON.stringify(i.look.map((w) => w.itemId).sort()) === ids);
    return { context, look, state: isOver ? "past" : worn.has(context.day) ? "worn" : set?.role === "current" ? "fixed" : "planned", title: idea?.title ?? null };
  });
  return { week, byAi, trip, entries: trip ? await entriesOf(tx, trip.id) : [], today };
}

/** What a sentence calls a day. A journey can have two Mondays. */
export const nameIn = ({ context: { profile } }: Planned, trip: Trip | null) => formatterFor(profile)[trip ? "shortDay" : "weekday"];
const washedAfterOf = ({ trip }: DayContext) => (trip?.washes ? WASHED_AFTER : undefined);

export function viewOf(loaded: Week): WeekView {
  const { week, byAi, trip, today } = loaded;
  const [first] = week;
  const { profile, t, wardrobe } = first.context;
  const name = nameIn(first, trip);
  const looks = week.map((d) => ({ day: d.context.day, look: d.look }));
  return {
    byAi, itemCount: wardrobe.length, located: profile.latitude !== null, hasUsual: profile.weekOccasions.length > 0,
    // Any Monday and the six days after it.
    usual: Array.from({ length: 7 }, (_, i) => usualOccasion(profile, `2024-01-0${i + 1}`)),
    trip: trip && tripView(loaded, trip),
    days: week.map(({ context, look, state, title }) => {
      const isDone = state === "worn" || state === "past";
      const repeated = isDone ? null : repeatOf(looks, context.day, context.byId, washedAfterOf(context));
      const ahead = daysBetween(today, context.day);
      return {
        day: context.day, ahead, state, occasion: context.plan.occasion, eveningOccasion: context.plan.eveningOccasion, note: context.plan.note, event: context.plan.event, title,
        weatherLine: context.weather && weatherLine(t, context.weather, context.degrees), mayChange: ahead >= UNSURE_FROM && context.weatherSource.kind === "forecast",
        pieces: (look ?? []).map((w) => pieceView(t, context.byId.get(w.itemId)!, w.slot)),
        problem: look && !isDone ? missingFrom(context, look).map((m) => m.text).join(" ") || (objection(context, look) ?? weatherHint(context, look)) : null,
        repeats: repeated ? t(`week.repeats.${repeated.what}`, { day: name(repeated.day) }) : look && !isDone ? reservedText(context, look) : null,
        trip: context.trip && { id: context.trip.id, place: context.trip.place },
      };
    }),
  };
}

/** The week as it is now. Opening it never plans or changes anything. */
export const loadWeekPage = (userId: string): Promise<WeekView> => withWeather(() => runAsUser(userId, (tx) => pageOf(tx, userId)));
export async function pageOf(tx: Tx, userId: string, trip: Trip | null = null) {
  const loaded = await loadWeek(tx, userId, trip);
  return { needs: weatherNeeds(userId, loaded.week.map((d) => d.context)), view: viewOf(loaded) };
}

type PlanRow = Partial<typeof dayPlans.$inferInsert>;
/** The occasion of the day stays as it is: its own, or the usual one of the weekday. */
export async function writeDay(tx: Tx, userId: string, { day, plan }: DayContext, change: PlanRow): Promise<void> {
  const set = { ...change, updatedAt: new Date() };
  await tx.insert(dayPlans).values({ userId, day, occasion: plan.ownOccasion, ...set }).onConflictDoUpdate({ target: [dayPlans.userId, dayPlans.day], set });
}

/** Finds looks for some days by the rules of the app. All other looks of the week count, so that nothing comes twice without need. */
export async function fill(tx: Tx, userId: string, week: Planned[], wanted: (day: Planned) => boolean, again = false): Promise<{ planned: string[]; empty: string[] }> {
  const open = week.filter(wanted);
  const looks = planWeek(week.flatMap((d): PlanDay[] => {
    const { day, search } = d.context;
    const washedAfter = washedAfterOf(d.context);
    if (open.includes(d)) return [{ day, search, washedAfter, kept: null, before: again ? d.look : null }];
    return d.look ? [{ day, search, washedAfter, kept: d.look }] : [];
  }));
  const [planned, empty]: string[][] = [[], []];
  for (const { context } of open) {
    const look = looks.get(context.day);
    (look ? planned : empty).push(context.day);
    if (look || context.plan.plannedLook) await writeDay(tx, userId, context, { plannedLook: look?.map((w) => w.itemId) ?? null });
  }
  return { planned, empty };
}

export const answer = async (tx: Tx, userId: string, trip: Trip | null, ok: boolean, text: string | null): Promise<WeekAnswer> => ({ ok, view: viewOf(await loadWeek(tx, userId, trip)), text });

/** What the page says after days were planned. */
export function plannedText(t: T, planned: number, empty: string[], name: (day: string) => string): string {
  return [planned > 0 && t("week.done.planned", { count: planned }), empty.length > 0 && t("week.done.empty", { days: listOf(t, empty.map(name)) })].filter(Boolean).join(" ") || t("week.done.nothing");
}

/** Fills the open days, and those whose planned look can no longer be worn. `again` proposes something else for every day the person has not decided. */
export async function planOpenDays(tx: Tx, userId: string, again: boolean, trip: Trip | null = null): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week } = await loadWeek(tx, userId, trip);
  const { planned, empty } = await fill(tx, userId, week, (d) => d.state === "open" || (d.state === "planned" && (again || objection(d.context, d.look!) !== null)), again);
  return answer(tx, userId, trip, planned.length > 0 || empty.length === 0, plannedText(week[0].context.t, planned.length, empty, nameIn(week[0], trip)));
}

const find = (week: Planned[], day: string) => week.find((d) => d.context.day === day);

/** The looks of two days change places, each with its pinned piece. Occasion, note and weather belong to the date and stay. */
export async function swapDays(tx: Tx, userId: string, first: string, second: string, trip: Trip | null = null): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week } = await loadWeek(tx, userId, trip);
  const { t } = week[0].context;
  const no = (text: string) => answer(tx, userId, trip, false, text);
  const [a, b] = [find(week, first), find(week, second)];
  if (!a || !b || a === b || (!a.look && !b.look) || a.state === "past" || b.state === "past") return no(t("week.error.past"));
  if (a.state === "worn" || b.state === "worn") return no(t("week.error.worn"));
  const name = nameIn(a, trip);
  for (const [from, to] of [[a, b], [b, a]]) {
    const reason = from.look && objection(to.context, from.look);
    if (reason) return no(t("week.error.blocked", { reason, day: name(to.context.day) }));
  }
  for (const [from, to] of [[a, b], [b, a]]) {
    await writeDay(tx, userId, to.context, {
      currentLook: from.look?.map((w) => w.itemId) ?? null, pinnedItemId: from.context.plan.pinnedId, plannedLook: null, aiLooks: null,
      ...(from.look && { occasion: to.context.plan.occasion }),
    });
  }
  return answer(tx, userId, trip, true, t("week.done.swapped", { first: name(first), second: name(second) }));
}

/** Takes the look off a day. Occasion, weather, note and a pinned piece stay. */
export async function clearDay(tx: Tx, userId: string, day: string, trip: Trip | null = null): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week } = await loadWeek(tx, userId, trip);
  const { t } = week[0].context;
  const found = find(week, day);
  if (!found || found.state === "past") return answer(tx, userId, trip, false, t("week.error.past"));
  if (found.state === "worn") return answer(tx, userId, trip, false, t("week.error.worn"));
  await writeDay(tx, userId, found.context, { currentLook: null, plannedLook: null, aiLooks: null });
  return answer(tx, userId, trip, true, t("week.done.cleared", { day: nameIn(found, trip)(day) }));
}

/**
 * What the person has in mind for a day. A look they decided on stays, also for another occasion. A look of the app was made for
 * the old one and is found anew. The rules of the app cannot read a note, so a new note alone changes no look.
 */
export async function setPurpose(tx: Tx, userId: string, day: string, { occasion, note }: { occasion: OccasionId; note: string }, trip: Trip | null = null): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week, byAi } = await loadWeek(tx, userId, trip);
  const before = find(week, day);
  if (!before || before.state === "past") return answer(tx, userId, trip, false, week[0].context.t("week.error.past"));
  const { t, plan } = before.context;
  const name = nameIn(before, trip)(day);
  const decided = before.state === "fixed" || before.state === "worn";
  const said: string[] = [];
  if (occasion !== plan.occasion) {
    await writeDay(tx, userId, before.context, { occasion, ...(!decided && { plannedLook: null, aiLooks: null }) });
    if (before.state === "planned") await fill(tx, userId, (await loadWeek(tx, userId, trip)).week, (d) => d.context.day === day);
    said.push(t(`week.done.occasion.${before.state === "planned" ? "again" : "only"}`, { day: name, occasion: occasionLabel(t, occasion) }));
  }
  if (note !== plan.note) {
    await writeDay(tx, userId, before.context, { note });
    said.push(t(note ? "week.done.note.saved" : "week.done.note.removed", { day: name }));
    if (note && byAi && !decided) said.push(t("week.done.note.forAi"));
  }
  return answer(tx, userId, trip, true, said.join(" ") || null);
}

/** Changes what is usual, and lets the days follow that have no occasion of their own and no look the person decided on. */
export async function followUsual(tx: Tx, userId: string, change: Partial<Pick<typeof profiles.$inferInsert, "weekOccasions" | "defaultOccasion">>): Promise<void> {
  await lockPlans(tx, userId);
  const before = (await loadWeek(tx, userId)).week;
  await tx.update(profiles).set({ ...change, updatedAt: new Date() }).where(eq(profiles.userId, userId));
  const { week } = await loadWeek(tx, userId);
  const moved = week.filter((d, i) => d.context.plan.occasion !== before[i].context.plan.occasion && isUndecided(d));
  for (const { context } of moved) if (context.plan.plannedLook || context.plan.aiLooks) await writeDay(tx, userId, context, { plannedLook: null, aiLooks: null });
  const days = new Set(moved.filter((d) => d.state === "planned").map((d) => d.context.day));
  if (days.size > 0) await fill(tx, userId, (await loadWeek(tx, userId)).week, (d) => days.has(d.context.day));
}

export async function saveUsualWeek(tx: Tx, userId: string, weekOccasions: OccasionId[]): Promise<WeekAnswer> {
  await followUsual(tx, userId, { weekOccasions });
  const { week } = await loadWeek(tx, userId);
  return answer(tx, userId, null, true, week[0].context.t(weekOccasions.length > 0 ? "week.done.usual" : "week.done.noUsual"));
}
