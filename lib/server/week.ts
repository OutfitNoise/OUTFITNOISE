import "server-only";
import { and, eq, gte } from "drizzle-orm";
import { formatterFor, listOf } from "@/i18n/format";
import { dayPlans, profiles, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { occasionLabel, type OccasionId } from "@/lib/domain/day";
import type { Look } from "@/lib/domain/types";
import { planWeek, repeatOf, type PlanDay } from "@/lib/domain/week";
import { weatherLine } from "@/lib/domain/weather";
import { lockPlans } from "@/lib/server/day-commands";
import { loadWeekContexts, usualOccasion, type DayContext } from "@/lib/server/day-context";
import { isByAi, weatherNeed, withWeather } from "@/lib/server/day-page";
import { aiLooksOf, objection, pieceView, setLook, weatherHint, type PieceView } from "@/lib/server/day-view";

/**
 * open: there is no look yet. planned: the app proposed it and may propose another one. fixed: the person chose, changed or
 * swapped it, so the app leaves it alone. worn: it is in the diary.
 */
export type DayState = "open" | "planned" | "fixed" | "worn";
export type WeekDay = {
  day: string; state: DayState; occasion: OccasionId; eveningOccasion: OccasionId | null; /** Own words about the day. */ note: string;
  weatherLine: string | null; /** So far ahead a forecast is often wrong. */ mayChange: boolean;
  pieces: PieceView[]; /** What the AI calls the look. */ title: string | null;
  /** Something the person should look at, and what an earlier day already has. */
  problem: string | null; repeats: string | null;
};
export type WeekView = {
  days: WeekDay[]; itemCount: number; byAi: boolean; located: boolean;
  /** One occasion per weekday, Monday first. */
  usual: OccasionId[]; hasUsual: boolean;
};
export type WeekAnswer = { ok: boolean; view: WeekView; text: string | null };

/** From this day on (0 is today) the page says that the weather may still change. */
const UNSURE_FROM = 5;

export type Planned = { context: DayContext; look: Look | null; state: DayState; title: string | null };
type Week = { week: Planned[]; byAi: boolean };
/** Every day with the look it has: what is set, and with the AI in charge its first idea, because "Today" shows it too. */
export async function loadWeek(tx: Tx, userId: string): Promise<Week> {
  const contexts = await loadWeekContexts(tx, userId);
  const byAi = await isByAi(tx, userId);
  const worn = new Set((await tx.select({ day: wearLog.wornOn }).from(wearLog).where(and(eq(wearLog.userId, userId), gte(wearLog.wornOn, contexts[0].day)))).map((w) => w.day));
  const week = contexts.map((context): Planned => {
    const ideas = aiLooksOf(context);
    const set = setLook(context);
    const look = set?.look ?? (byAi ? ideas[0]?.look : undefined) ?? null;
    if (!look) return { context, look, state: "open", title: null };
    const ids = JSON.stringify(look.map((w) => w.itemId).sort());
    const idea = set?.role === "current" ? undefined : ideas.find((i) => JSON.stringify(i.look.map((w) => w.itemId).sort()) === ids);
    return { context, look, state: worn.has(context.day) ? "worn" : set?.role === "current" ? "fixed" : "planned", title: idea?.title ?? null };
  });
  return { week, byAi };
}

export const weekdayIn = ({ profile }: DayContext) => formatterFor(profile).weekday;

export function viewOf({ week, byAi }: Week): WeekView {
  const [{ context: today }] = week;
  const { profile, t } = today;
  const looks = week.map((d) => ({ day: d.context.day, look: d.look }));
  return {
    byAi, itemCount: today.wardrobe.length, located: profile.latitude !== null, hasUsual: profile.weekOccasions.length > 0,
    // Any Monday and the six days after it.
    usual: Array.from({ length: 7 }, (_, i) => usualOccasion(profile, `2024-01-0${i + 1}`)),
    days: week.map(({ context, look, state, title }, ahead) => {
      const repeated = state === "worn" ? null : repeatOf(looks, context.day, context.byId);
      return {
        day: context.day, state, occasion: context.plan.occasion, eveningOccasion: context.plan.eveningOccasion, note: context.plan.note, title,
        weatherLine: context.weather && weatherLine(t, context.weather, context.degrees), mayChange: ahead >= UNSURE_FROM && context.weatherSource.kind === "forecast",
        pieces: (look ?? []).map((w) => pieceView(t, context.byId.get(w.itemId)!, w.slot)),
        problem: look && state !== "worn" ? objection(context, look) ?? weatherHint(context, look) : null,
        repeats: repeated && t(`week.repeats.${repeated.what}`, { day: weekdayIn(context)(repeated.day) }),
      };
    }),
  };
}

/** The week as it is now. Opening it never plans or changes anything. */
export const loadWeekPage = (userId: string): Promise<WeekView> => withWeather(userId, () => runAsUser(userId, async (tx) => {
  const loaded = await loadWeek(tx, userId);
  return { ...weatherNeed(loaded.week.map((d) => d.context)), view: viewOf(loaded) };
}));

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
    if (open.includes(d)) return [{ day, search, kept: null, before: again ? d.look : null }];
    return d.look ? [{ day, search, kept: d.look }] : [];
  }));
  const [planned, empty]: string[][] = [[], []];
  for (const { context } of open) {
    const look = looks.get(context.day);
    (look ? planned : empty).push(context.day);
    if (look || context.plan.plannedLook) await writeDay(tx, userId, context, { plannedLook: look?.map((w) => w.itemId) ?? null });
  }
  return { planned, empty };
}

const answer = async (tx: Tx, userId: string, ok: boolean, text: string | null): Promise<WeekAnswer> => ({ ok, view: viewOf(await loadWeek(tx, userId)), text });

/** Fills the open days, and those whose planned look can no longer be worn. `again` proposes something else for every day the person has not decided. */
export async function planOpenDays(tx: Tx, userId: string, again: boolean): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week } = await loadWeek(tx, userId);
  const { planned, empty } = await fill(tx, userId, week, (d) => d.state === "open" || (d.state === "planned" && (again || objection(d.context, d.look!) !== null)), again);
  const { t } = week[0].context;
  const names = listOf(t, empty.map(weekdayIn(week[0].context)));
  const text = [planned.length > 0 && t("week.done.planned", { count: planned.length }), empty.length > 0 && t("week.done.empty", { days: names })].filter(Boolean).join(" ");
  return answer(tx, userId, planned.length > 0 || empty.length === 0, text || t("week.done.nothing"));
}

const find = (week: Planned[], day: string) => week.find((d) => d.context.day === day);

/** The looks of two days change places, each with its pinned piece. Occasion, note and weather belong to the date and stay. */
export async function swapDays(tx: Tx, userId: string, first: string, second: string): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week } = await loadWeek(tx, userId);
  const { t } = week[0].context;
  const no = (text: string) => answer(tx, userId, false, text);
  const [a, b] = [find(week, first), find(week, second)];
  if (!a || !b || a === b || (!a.look && !b.look)) return no(t("week.error.past"));
  if (a.state === "worn" || b.state === "worn") return no(t("week.error.worn"));
  const name = weekdayIn(a.context);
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
  return answer(tx, userId, true, t("week.done.swapped", { first: name(first), second: name(second) }));
}

/** Takes the look off a day. Occasion, weather, note and a pinned piece stay. */
export async function clearDay(tx: Tx, userId: string, day: string): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week } = await loadWeek(tx, userId);
  const { t } = week[0].context;
  const found = find(week, day);
  if (!found) return answer(tx, userId, false, t("week.error.past"));
  if (found.state === "worn") return answer(tx, userId, false, t("week.error.worn"));
  await writeDay(tx, userId, found.context, { currentLook: null, plannedLook: null, aiLooks: null });
  return answer(tx, userId, true, t("week.done.cleared", { day: weekdayIn(found.context)(day) }));
}

/**
 * What the person has in mind for a day. A look they decided on stays, also for another occasion. A look of the app was made for
 * the old one and is found anew. The rules of the app cannot read a note, so a new note alone changes no look.
 */
export async function setPurpose(tx: Tx, userId: string, day: string, { occasion, note }: { occasion: OccasionId; note: string }): Promise<WeekAnswer> {
  await lockPlans(tx, userId);
  const { week, byAi } = await loadWeek(tx, userId);
  const before = find(week, day);
  if (!before) return answer(tx, userId, false, week[0].context.t("week.error.past"));
  const { t, plan } = before.context;
  const name = weekdayIn(before.context)(day);
  const decided = before.state === "fixed" || before.state === "worn";
  const said: string[] = [];
  if (occasion !== plan.occasion) {
    await writeDay(tx, userId, before.context, { occasion, ...(!decided && { plannedLook: null, aiLooks: null }) });
    if (before.state === "planned") await fill(tx, userId, (await loadWeek(tx, userId)).week, (d) => d.context.day === day);
    said.push(t(`week.done.occasion.${before.state === "planned" ? "again" : "only"}`, { day: name, occasion: occasionLabel(t, occasion) }));
  }
  if (note !== plan.note) {
    await writeDay(tx, userId, before.context, { note });
    said.push(t(note ? "week.done.note.saved" : "week.done.note.removed", { day: name }));
    if (note && byAi && !decided) said.push(t("week.done.note.forAi"));
  }
  return answer(tx, userId, true, said.join(" ") || null);
}

/** Changes what is usual, and lets the days follow that have no occasion of their own and no look the person decided on. */
export async function followUsual(tx: Tx, userId: string, change: Partial<Pick<typeof profiles.$inferInsert, "weekOccasions" | "defaultOccasion">>): Promise<void> {
  await lockPlans(tx, userId);
  const before = (await loadWeek(tx, userId)).week;
  await tx.update(profiles).set({ ...change, updatedAt: new Date() }).where(eq(profiles.userId, userId));
  const { week } = await loadWeek(tx, userId);
  const moved = week.filter((d, i) => d.context.plan.occasion !== before[i].context.plan.occasion && (d.state === "open" || d.state === "planned"));
  for (const { context } of moved) if (context.plan.plannedLook || context.plan.aiLooks) await writeDay(tx, userId, context, { plannedLook: null, aiLooks: null });
  const days = new Set(moved.filter((d) => d.state === "planned").map((d) => d.context.day));
  if (days.size > 0) await fill(tx, userId, (await loadWeek(tx, userId)).week, (d) => days.has(d.context.day));
}

export async function saveUsualWeek(tx: Tx, userId: string, weekOccasions: OccasionId[]): Promise<WeekAnswer> {
  await followUsual(tx, userId, { weekOccasions });
  const { week } = await loadWeek(tx, userId);
  return answer(tx, userId, true, week[0].context.t(weekOccasions.length > 0 ? "week.done.usual" : "week.done.noUsual"));
}
