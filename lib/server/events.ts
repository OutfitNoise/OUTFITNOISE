import "server-only";
import { and, asc, desc, eq, gt, gte, isNotNull, lt, lte, sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { formatterFor } from "@/i18n/format";
import { translatorFor } from "@/i18n/translator";
import { dayPlans, tripItems, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { addDays, addressOf, daysBetween, WEEK_DAYS, type OccasionId } from "@/lib/domain/day";
import { FIRST_REMINDER, isDue, MAX_EVENTS } from "@/lib/domain/events";
import { MAX_DAYS_AHEAD, phaseOf } from "@/lib/domain/trip";
import { forgetDays, lockPlans, type Failure } from "@/lib/server/day-commands";
import { loadDays, type DayContext } from "@/lib/server/day-context";
import { missingFrom, objection, pieceView, setLook, toLook, type PieceView } from "@/lib/server/day-view";
import { getProfile, localDay } from "@/lib/server/profile";
import { beforePacking } from "@/lib/server/trips";
import { writeDay } from "@/lib/server/week";

const MAX_PAST = 20;
export type EventInput = { event: string; day: string; occasion: OccasionId; eveningOccasion: OccasionId | null; note: string };
export type EventSummary = EventInput & {
  /** Days from today. Negative: it is over. */ ahead: number;
  /** The look the person chose for it. */ pieces: PieceView[];
  /** What this look still lacks, one sentence per piece. */ missing: string[];
};
export type SavedEvent = { ok: true; day: string } | Failure;

/** Takes back everything the transaction has done and tells the person why. */
class Refused extends Error {}
const refuse = (text: string): never => { throw new Refused(text); };
const orRefusal = (work: Promise<SavedEvent>): Promise<SavedEvent> => work.catch((error) => { if (error instanceof Refused) return { ok: false, text: error.message }; throw error; });

async function clock(tx: Tx, userId: string) {
  const profile = await getProfile(tx, userId);
  return { profile, today: localDay(profile.timezone), t: translatorFor(resolveLocale({ saved: profile.locale })), format: formatterFor(profile) };
}
const chosenFor = (context: DayContext) => { const set = setLook(context); return set?.role === "current" ? set.look : null; };

/** The next event first. Those that are over come after them, the latest of them first. */
export async function loadEvents(tx: Tx, userId: string): Promise<{ upcoming: EventSummary[]; past: EventSummary[]; today: string }> {
  const { profile, today } = await clock(tx, userId);
  const daysOf = async (which: ReturnType<typeof gte>, order: ReturnType<typeof asc>, limit: number) =>
    (await tx.select({ day: dayPlans.day }).from(dayPlans).where(and(eq(dayPlans.userId, userId), isNotNull(dayPlans.event), which)).orderBy(order).limit(limit)).map((e) => e.day);
  const [ahead, over] = [await daysOf(gte(dayPlans.day, today), asc(dayPlans.day), 2 * MAX_EVENTS), await daysOf(lt(dayPlans.day, today), desc(dayPlans.day), MAX_PAST)];
  const events = (await loadDays(tx, userId, profile, [...ahead, ...over])).map((context): EventSummary => {
    const { t, day, plan: { event, occasion, eveningOccasion, note } } = context;
    const look = chosenFor(context) ?? [];
    return {
      event: event!, day, occasion, eveningOccasion, note, ahead: daysBetween(today, day),
      pieces: look.map((w) => pieceView(t, context.byId.get(w.itemId)!, w.slot)), missing: day < today ? [] : missingFrom(context, look).map((m) => m.text),
    };
  });
  return { today, upcoming: events.slice(0, ahead.length), past: events.slice(ahead.length) };
}

/** Puts a look on the day of an event. Before a journey its pieces join the packing list, because the event is reason enough to take them along. */
async function putLook(tx: Tx, userId: string, day: string, itemIds: string[], { pinnedId, isMoving }: { pinnedId?: string | null; /** It was chosen before, so it stays as it is and the page says what is missing. */ isMoving?: boolean } = {}): Promise<void> {
  const { profile, today } = await clock(tx, userId);
  const [context] = await loadDays(tx, userId, profile, [day]);
  const look = toLook(context, itemIds) ?? refuse(context.t("day.error.gone"));
  const { trip } = context;
  const canPack = !!trip && phaseOf(trip, today) === "ahead";
  const reason = isMoving ? null : objection(canPack ? { ...context, search: beforePacking(context) } : context, look);
  if (reason) refuse(reason);
  if (canPack) await tx.insert(tripItems).values(itemIds.map((itemId) => ({ userId, tripId: trip.id, itemId }))).onConflictDoNothing();
  const pinned = pinnedId ?? context.plan.pinnedId;
  await writeDay(tx, userId, context, { occasion: context.plan.occasion, currentLook: itemIds, pinnedItemId: pinned && itemIds.includes(pinned) ? pinned : null });
}

/**
 * Adds an event, or changes the one on the day `from`. When it moves, its look moves along. `itemIds`: a look the person has
 * already chosen for it. A look of the app was found for another question, so it goes.
 */
export const saveEvent = (userId: string, input: EventInput, { from = null, itemIds }: { from?: string | null; itemIds?: string[] } = {}): Promise<SavedEvent> => orRefusal(runAsUser(userId, async (tx) => {
  await lockPlans(tx, userId);
  const { profile, today, t, format } = await clock(tx, userId);
  const { day } = input;
  const ahead = daysBetween(today, day);
  if (ahead < 0 || (from && from < today)) refuse(t("events.error.past"));
  if (ahead > MAX_DAYS_AHEAD) refuse(t("events.error.tooFar"));
  const [before] = from ? await loadDays(tx, userId, profile, [from]) : [];
  if (from && !before?.plan.event) refuse(t("events.error.gone"));
  const [target] = await loadDays(tx, userId, profile, [day]);
  const isElsewhere = from !== day;
  const moving = isElsewhere && before ? chosenFor(before)?.map((w) => w.itemId) : undefined;
  if (isElsewhere) {
    if (target.plan.event) refuse(t("events.error.taken", { event: target.plan.event, date: format.shortMonthDay(day) }));
    if ((moving ?? itemIds) && target.plan.currentLook) refuse(t("events.error.hasLook", { date: format.shortMonthDay(day) }));
  }
  if (!from && await tx.$count(dayPlans, and(isNotNull(dayPlans.event), gte(dayPlans.day, today))) >= MAX_EVENTS) refuse(t("events.error.tooMany"));

  if (before && isElsewhere) {
    // What was worn on that day was worn on that day.
    const isWorn = await tx.$count(wearLog, eq(wearLog.wornOn, before.day)) > 0;
    if (isWorn) await writeDay(tx, userId, before, { event: null }); else await forgetDays(tx, userId, [before.day]);
  }
  const { plan } = target;
  // What the person had already written down for a day is not lost when it becomes an event.
  const own = { event: input.event, occasion: input.occasion, eveningOccasion: input.eveningOccasion ?? (from ? null : plan.eveningOccasion), note: input.note || (from ? "" : plan.note) };
  const isNewQuestion = (["event", "occasion", "eveningOccasion", "note"] as const).some((part) => own[part] !== plan[part]);
  await writeDay(tx, userId, target, { ...own, ...(isNewQuestion && { plannedLook: null, aiLooks: null }) });
  if (moving) await putLook(tx, userId, day, moving, { pinnedId: before!.plan.pinnedId, isMoving: true });
  else if (itemIds) await putLook(tx, userId, day, itemIds);
  return { ok: true, day };
}));

/** A look the person has laid out or saved becomes the one for an event. */
export const reserveLook = (userId: string, day: string, itemIds: string[]): Promise<SavedEvent> => orRefusal(runAsUser(userId, async (tx) => {
  await lockPlans(tx, userId);
  const { profile, today, t } = await clock(tx, userId);
  const [context] = await loadDays(tx, userId, profile, [day]);
  if (!context.plan.event || day < today) refuse(t("events.error.gone"));
  await putLook(tx, userId, day, itemIds);
  return { ok: true, day };
}));

/** In the week and on a journey the day keeps its look. Nobody could reach any other day any more, so its plan goes along. */
export async function deleteEvent(tx: Tx, userId: string, day: string): Promise<void> {
  await lockPlans(tx, userId);
  const { profile, today } = await clock(tx, userId);
  const [context] = await loadDays(tx, userId, profile, [day]);
  if (!context.plan.event) return;
  if (daysBetween(today, day) >= WEEK_DAYS && !context.trip) await forgetDays(tx, userId, [day]);
  else await writeDay(tx, userId, context, { event: null });
}

/** `release`: the one piece that is missing can be reported back right there. With more of them the page of the event has a button for each. */
export type Reminder = { day: string; href: string; text: string; release: { itemId: string; button: string } | null };
/** What the looks of the next events need and is in the laundry or lent out. */
export const loadReminders = (userId: string): Promise<Reminder[]> => runAsUser(userId, async (tx) => {
  const { profile, today, t } = await clock(tx, userId);
  const look = sql`coalesce(${dayPlans.currentLook}, ${dayPlans.plannedLook})`;
  const rows = await tx.select({ day: dayPlans.day }).from(dayPlans).where(and(
    eq(dayPlans.userId, userId), isNotNull(dayPlans.event), gt(dayPlans.day, today), lte(dayPlans.day, addDays(today, FIRST_REMINDER)),
    // On almost every visit nothing is missing, and then the closet need not be read.
    sql`EXISTS (SELECT 1 FROM app.items i WHERE i.user_id = ${userId} AND i.id = ANY(${look}) AND i.availability <> 'available')`,
  )).orderBy(asc(dayPlans.day));
  return (await loadDays(tx, userId, profile, rows.map((r) => r.day))).flatMap((context): Reminder[] => {
    const ahead = daysBetween(today, context.day);
    const due = missingFrom(context, setLook(context)?.look ?? []).filter(({ block }) => (block === "laundry" || block === "lent") && isDue(block, ahead));
    if (due.length === 0) return [];
    const [{ itemId, button }] = due;
    return [{
      day: context.day, href: addressOf(context.day, ahead)!, text: t("events.reminder", { event: context.plan.event!, days: ahead, missing: due.map((m) => m.text).join(" ") }),
      release: due.length === 1 && button ? { itemId, button } : null,
    }];
  });
});

/** For each piece the next event whose look needs it, in words. */
export async function reservedPieces(tx: Tx, userId: string): Promise<Record<string, string>> {
  const { today, t, format } = await clock(tx, userId);
  const rows = await tx.select({ event: dayPlans.event, day: dayPlans.day, look: dayPlans.currentLook }).from(dayPlans)
    .where(and(eq(dayPlans.userId, userId), isNotNull(dayPlans.event), isNotNull(dayPlans.currentLook), gte(dayPlans.day, today))).orderBy(desc(dayPlans.day));
  return Object.fromEntries(rows.flatMap(({ event, day, look }) => look!.map((id) => [id, t("wardrobe.detail.reserved", { event: event!, date: format.shortMonthDay(day) })])));
}
