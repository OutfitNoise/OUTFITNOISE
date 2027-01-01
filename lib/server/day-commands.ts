import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";
import {
  dailyExclusions, dayPlans, itemPairs, items, learnedPreferences, outfitFeedback, outfitItems, outfits, profiles, tripItems, wearLog,
} from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import type { OccasionId } from "@/lib/domain/day";
import { FEEDBACK_REASONS, type FeedbackReason } from "@/lib/domain/feedback";
import { blockOf } from "@/lib/domain/rules";
import { repair } from "@/lib/domain/search";
import { lookKey, type Look } from "@/lib/domain/types";
import { canonical } from "@/lib/domain/vocabulary";
import type { ManualWeather } from "@/lib/domain/weather";
import { loadDayContext, type DayChoice, type DayContext } from "@/lib/server/day-context";
import { lookView, objection, toLook, type LookView } from "@/lib/server/day-view";
import { getProfile } from "@/lib/server/profile";

const low = (value: string) => value.toLocaleLowerCase("de");
export type Failure = { ok: false; text: string };
const no = (text: string): Failure => ({ ok: false, text });

type PlanChange = Partial<{
  occasion: OccasionId; eveningOccasion: OccasionId | null; note: string; pinnedItemId: string | null;
  manualWeather: ManualWeather | null; currentLook: string[] | null;
}>;

/** One change of the plans at a time, so that a week planned in another tab never belongs to an occasion that is gone. */
export const lockPlans = async (tx: Tx, userId: string): Promise<void> => {
  await tx.select({ id: profiles.userId }).from(profiles).where(eq(profiles.userId, userId)).for("no key update");
};

/** A new occasion, pin or weather is a new question, so the previous choice and the looks of the AI no longer bind. Only the look chosen for an event stays, until the person chooses another one. */
export async function changePlan(tx: Tx, userId: string, choice: DayChoice, change: PlanChange): Promise<void> {
  await lockPlans(tx, userId);
  const { day, plan } = await loadDayContext(tx, userId, choice);
  const keepsLook = "currentLook" in change;
  const set = { ...change, ...(keepsLook ? {} : { ...(!plan.event && { currentLook: null }), plannedLook: null, aiLooks: null }), updatedAt: new Date() };
  await tx.insert(dayPlans).values({ userId, day, occasion: plan.ownOccasion, ...set })
    .onConflictDoUpdate({ target: [dayPlans.userId, dayPlans.day], set });
}

/** Days nobody can reach any more, with everything that was planned for them. */
export async function forgetDays(tx: Tx, userId: string, days: string[]): Promise<void> {
  if (days.length === 0) return;
  await tx.delete(dayPlans).where(and(eq(dayPlans.userId, userId), inArray(dayPlans.day, days)));
  await tx.delete(dailyExclusions).where(and(eq(dailyExclusions.userId, userId), inArray(dailyExclusions.day, days)));
}

/** The look and the occasion it was chosen for belong together from now on, also when the usual week changes. */
async function rememberLook(tx: Tx, userId: string, context: DayContext, look: Look): Promise<void> {
  const set = { occasion: context.plan.occasion, currentLook: look.map((w) => w.itemId), updatedAt: new Date() };
  await tx.insert(dayPlans).values({ userId, day: context.day, ...set }).onConflictDoUpdate({ target: [dayPlans.userId, dayPlans.day], set });
}

export type SwapRequest = {
  choice: DayChoice; itemIds: string[]; outId: string;
  /** Undefined = the best replacement. */
  preferredId?: string;
  /** "Not today" also keeps the garment out of today's suggestions. */
  notToday: boolean;
  /** The person saw the preview and agreed to more than one change. */
  acceptMore: boolean;
};
export type SwapResult = { ok: true; look: LookView } | Failure;

export async function swapPiece(tx: Tx, userId: string, request: SwapRequest): Promise<SwapResult> {
  const context = await loadDayContext(tx, userId, request.choice);
  const look = toLook(context, request.itemIds);
  if (!look || !look.some((w) => w.itemId === request.outId)) return no(context.t("day.error.gone"));
  const { excludedToday } = context.search.restrictions;
  const result = repair(context.search, look, request.outId, request.preferredId);
  if (result.kind === "none") return no(context.t("day.error.noReplacement"));
  if (result.kind === "preview" && !request.acceptMore) return no(context.t("day.error.needsMore"));
  if (request.notToday) {
    await tx.insert(dailyExclusions).values({ userId, day: context.day, itemId: request.outId }).onConflictDoNothing();
    context.search.restrictions.excludedToday = new Set([...excludedToday, request.outId]);
  }
  await rememberLook(tx, userId, context, result.look);
  return { ok: true, look: lookView(context, result.look, "current") };
}

/** Restores the look and the preference for today together, or explains why the old garment is out of reach. */
export async function undoSwap(
  tx: Tx, userId: string, request: { choice: DayChoice; itemIds: string[]; releaseId: string | null },
): Promise<SwapResult> {
  const context = await loadDayContext(tx, userId, request.choice);
  const look = toLook(context, request.itemIds);
  if (!look) return no(context.t("day.error.gone"));
  if (request.releaseId) {
    const excluded = new Set(context.search.restrictions.excludedToday);
    excluded.delete(request.releaseId);
    context.search.restrictions.excludedToday = excluded;
  }
  const reason = objection(context, look);
  if (reason) return no(context.t("day.error.keepsSelection", { reason }));
  if (request.releaseId) {
    await tx.delete(dailyExclusions)
      .where(and(eq(dailyExclusions.userId, userId), eq(dailyExclusions.day, context.day), eq(dailyExclusions.itemId, request.releaseId)));
  }
  await rememberLook(tx, userId, context, look);
  return { ok: true, look: lookView(context, look, "current") };
}

/**
 * An outfit the person chose or built becomes the look of the day. The piece it began with is the one the day is about, so
 * that new suggestions keep it. An earlier one that is not part of this outfit gives way.
 */
export async function planLook(tx: Tx, userId: string, request: { itemIds: string[]; leadId: string | null }): Promise<{ ok: true } | Failure> {
  const context = await loadDayContext(tx, userId, "today");
  const look = toLook(context, request.itemIds);
  if (!look) return no(context.t("day.error.gone"));
  const reason = objection(context, look);
  if (reason) return no(reason);
  const pinnedItemId = [request.leadId, context.plan.pinnedId].find((id) => id && request.itemIds.includes(id)) ?? null;
  await changePlan(tx, userId, "today", { currentLook: request.itemIds, pinnedItemId });
  return { ok: true };
}

/** One row per combination, however often it is saved, worn or rated. */
async function ensureOutfit(tx: Tx, userId: string, look: Look, values: { source: "suggestion" | "manual"; title?: string; saved?: boolean }) {
  const comboKey = lookKey(look);
  await tx.insert(outfits).values({ userId, comboKey, source: values.source, title: values.title, saved: values.saved ?? false })
    .onConflictDoUpdate({
      target: [outfits.userId, outfits.comboKey],
      set: {
        ...(values.title ? { title: values.title } : {}),
        saved: values.saved === undefined ? sql`${outfits.saved}` : values.saved,
      },
    });
  const [{ id }] = await tx.select({ id: outfits.id }).from(outfits).where(eq(outfits.comboKey, comboKey));
  await tx.insert(outfitItems).values(look.map((w) => ({ userId, outfitId: id, ...w }))).onConflictDoNothing();
  return id;
}

const lockItems = (tx: Tx, ids: string[]) =>
  tx.execute(sql`SELECT id FROM app.items WHERE ${inArray(sql`id`, ids)} ORDER BY id FOR SHARE`);

export type WearResult = { ok: true; wearId: string; lookKey: string } | Failure;

/** Locks the garments first, so a jacket lent on another device a moment ago cannot slip through. */
export async function wearLook(tx: Tx, userId: string, request: { choice: DayChoice; itemIds: string[] }): Promise<WearResult> {
  if (request.itemIds.length > 0) await lockItems(tx, request.itemIds);
  const context = await loadDayContext(tx, userId, request.choice);
  const look = toLook(context, request.itemIds);
  if (!look) return no(context.t("day.error.gone"));
  const reason = objection(context, look);
  if (reason) return no(context.t("day.error.nothingLogged", { reason }));
  const outfitId = await ensureOutfit(tx, userId, look, { source: "suggestion" });
  await tx.insert(wearLog).values({ userId, outfitId, wornOn: context.day, occasion: context.plan.occasion }).onConflictDoNothing();
  const [{ id }] = await tx.select({ id: wearLog.id }).from(wearLog)
    .where(and(eq(wearLog.outfitId, outfitId), eq(wearLog.wornOn, context.day)));
  await rememberLook(tx, userId, context, look);
  return { ok: true, wearId: id, lookKey: lookKey(look) };
}

export async function undoWear(tx: Tx, wearId: string): Promise<void> {
  await tx.delete(wearLog).where(eq(wearLog.id, wearId));
}

/** Saving needs a complete own combination; garments in the laundry or at home are fine. */
export async function saveOutfit(
  tx: Tx, userId: string, request: { itemIds: string[]; title: string; source: "suggestion" | "manual" },
): Promise<{ ok: true; outfitId: string } | Failure> {
  const context = await loadDayContext(tx, userId, "today");
  const look = toLook(context, request.itemIds);
  if (!look) return no(context.t("day.error.gone"));
  const everythingFree = { ...context, byId: new Map([...context.byId].map(([id, g]) => [id, { ...g, availability: "available" as const, neverWear: false }])) };
  everythingFree.search = { ...context.search, restrictions: { ...context.search.restrictions, excludedToday: new Set(), neverTerms: [], packed: undefined } };
  const reason = objection(everythingFree, look);
  if (reason) return no(reason);
  return { ok: true, outfitId: await ensureOutfit(tx, userId, look, { source: request.source, title: request.title.trim() || undefined, saved: true }) };
}

export async function unsaveOutfit(tx: Tx, outfitId: string): Promise<void> {
  await tx.update(outfits).set({ saved: false }).where(eq(outfits.id, outfitId));
}

async function learn(tx: Tx, userId: string, key: string, delta: number): Promise<void> {
  await tx.insert(learnedPreferences).values({ userId, key, weight: delta }).onConflictDoUpdate({
    target: [learnedPreferences.userId, learnedPreferences.key],
    set: {
      weight: sql`greatest(-1, least(1, ${learnedPreferences.weight} + ${delta}::real))`,
      evidence: sql`${learnedPreferences.evidence} + 1`, updatedAt: new Date(),
    },
  });
}

export async function giveFeedback(
  tx: Tx, userId: string, request: { itemIds: string[]; verdict: -1 | 1; reasons: FeedbackReason[]; note?: string },
): Promise<{ ok: true } | Failure> {
  const context = await loadDayContext(tx, userId, "today");
  const look = toLook(context, request.itemIds);
  if (!look) return no(context.t("day.error.gone"));
  const reasons = [...new Set(request.reasons)].filter((r) => FEEDBACK_REASONS[r].verdict === request.verdict);
  const outfitId = await ensureOutfit(tx, userId, look, { source: "suggestion" });
  const [before] = await tx.select().from(outfitFeedback).where(eq(outfitFeedback.outfitId, outfitId)).for("update");
  const set = { verdict: request.verdict, reasons, note: request.note ?? "", updatedAt: new Date() };
  await tx.insert(outfitFeedback).values({ userId, outfitId, ...set })
    .onConflictDoUpdate({ target: [outfitFeedback.userId, outfitFeedback.outfitId], set });
  if (!context.profile.learningEnabled) return { ok: true };
  // Only reasons that are new for this look teach something; a second click changes nothing.
  for (const reason of reasons.filter((r) => !before?.reasons.includes(r))) {
    for (const [key, delta] of Object.entries(FEEDBACK_REASONS[reason].learn)) {
      const garments = look.map((w) => context.byId.get(w.itemId)!);
      const keys = key === "colors" ? garments.flatMap((g) => (g.colorName ? [`color:${low(canonical("colors", g.colorName))}`] : []))
        : key === "tags" ? garments.flatMap((g) => g.styleTags.map((t) => `tag:${low(t)}`)) : [key];
      for (const one of new Set(keys)) await learn(tx, userId, one, delta);
    }
  }
  return { ok: true };
}

/** One opinion per garment: a new one replaces the old one instead of adding up. */
export async function rateItem(tx: Tx, userId: string, itemId: string, verdict: -1 | 1): Promise<{ ok: true } | Failure> {
  const profile = await getProfile(tx, userId);
  const t = translatorFor(resolveLocale({ saved: profile.locale }));
  if (!(await tx.$count(items, eq(items.id, itemId)))) return no(t("errors.itemGone"));
  if (!profile.learningEnabled) return no(t("day.error.learningOff"));
  const set = { weight: verdict * 0.5, evidence: 1, muted: false, confirmed: true, updatedAt: new Date() };
  await tx.insert(learnedPreferences).values({ userId, key: `item:${itemId}`, ...set })
    .onConflictDoUpdate({ target: [learnedPreferences.userId, learnedPreferences.key], set });
  return { ok: true };
}

/** The answer to "Does the jacket fit over the sweater?". A "no" is a hard rule from now on. */
export async function answerFit(tx: Tx, userId: string, request: { innerId: string; outerId: string; fits: boolean }): Promise<void> {
  const relation = request.fits ? "fits_over" : "not_over";
  await tx.insert(itemPairs).values({ userId, itemA: request.innerId, itemB: request.outerId, relation })
    .onConflictDoUpdate({ target: [itemPairs.userId, itemPairs.itemA, itemPairs.itemB], set: { relation, updatedAt: new Date() } });
}

/** "It is back" / "Allow it today after all" / "Take it along" from the conflict screen. */
export async function releaseItem(tx: Tx, userId: string, request: { choice: DayChoice; itemId: string }): Promise<void> {
  const context = await loadDayContext(tx, userId, request.choice);
  const g = context.byId.get(request.itemId);
  if (!g) return;
  await tx.delete(dailyExclusions)
    .where(and(eq(dailyExclusions.userId, userId), eq(dailyExclusions.day, context.day), eq(dailyExclusions.itemId, g.id)));
  const block = blockOf(g, context.search.restrictions) ?? context.away.get(g.id);
  if (block === "not_packed") {
    await tx.insert(tripItems).values({ userId, tripId: context.trip!.id, itemId: g.id, byHand: true }).onConflictDoNothing();
  }
  if (block === "lent" || block === "laundry") {
    await tx.execute(sql`UPDATE app.items SET availability = 'available', updated_at = now() WHERE id = ${g.id}`);
  }
}

