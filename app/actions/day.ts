"use server";
import { z } from "zod";
import { getLocale } from "@/i18n/server";
import { requireUserId } from "@/lib/auth/session";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { isOccasion, type OccasionId } from "@/lib/domain/day";
import { isFeedbackReason, type FeedbackReason } from "@/lib/domain/feedback";
import {
  answerFit, changePlan, giveFeedback, rateItem, releaseItem, saveOutfit, swapPiece, undoSwap, undoWear, unsaveOutfit,
  wearLook,
} from "@/lib/server/day-commands";
import { findIdea } from "@/lib/server/idea";
import { loadDayContext } from "@/lib/server/day-context";
import { buildDayView, type DayView } from "@/lib/server/day-view";
import { refreshForecast, searchPlaces } from "@/lib/server/weather";

const choice = z.enum(["today", "tomorrow"]);
const ids = z.array(z.uuid()).min(1).max(12);
const occasion = z.string().refine(isOccasion).transform((v) => v as OccasionId);
const degrees = z.number().min(-40).max(50);

export async function loadDayAction(day: "today" | "tomorrow", waiveOuter = false): Promise<DayView> {
  const parsed = choice.parse(day);
  return withUserTransaction(async (tx, userId) => buildDayView(tx, await loadDayContext(tx, userId, parsed), { waiveOuter: waiveOuter === true }));
}

const planSchema = z.object({
  occasion: occasion.optional(), eveningOccasion: occasion.nullable().optional(), note: z.string().trim().max(200).optional(),
  pinnedItemId: z.uuid().nullable().optional(),
  manualWeather: z.object({ morning: degrees, midday: degrees, evening: degrees, rain: z.boolean(), wind: z.boolean() }).nullable().optional(),
});
export async function changePlanAction(day: "today" | "tomorrow", change: z.input<typeof planSchema>): Promise<DayView> {
  const [parsedDay, parsed] = [choice.parse(day), planSchema.parse(change)];
  await withUserTransaction((tx, userId) => changePlan(tx, userId, parsedDay, parsed));
  return loadDayAction(parsedDay);
}

const swapSchema = z.object({
  choice, itemIds: ids, outId: z.uuid(), preferredId: z.uuid().optional(), notToday: z.boolean(), acceptMore: z.boolean(),
});
export async function swapAction(request: z.input<typeof swapSchema>) {
  const parsed = swapSchema.parse(request);
  return withUserTransaction((tx, userId) => swapPiece(tx, userId, parsed));
}

const undoSchema = z.object({ choice, itemIds: ids, releaseId: z.uuid().nullable() });
export async function undoSwapAction(request: z.input<typeof undoSchema>) {
  const parsed = undoSchema.parse(request);
  return withUserTransaction((tx, userId) => undoSwap(tx, userId, parsed));
}

/** Only today can be worn. Tomorrow's choice is kept through undoSwapAction without a release. */
export async function wearAction(itemIds: string[]) {
  const request = { choice: "today" as const, itemIds: ids.parse(itemIds) };
  return withUserTransaction((tx, userId) => wearLook(tx, userId, request));
}
export async function undoWearAction(wearId: string) {
  const id = z.uuid().parse(wearId);
  await withUserTransaction((tx) => undoWear(tx, id));
}

export async function saveOutfitAction(itemIds: string[], title: string, source: "suggestion" | "manual") {
  const request = { itemIds: ids.parse(itemIds), title: z.string().max(80).parse(title), source: z.enum(["suggestion", "manual"]).parse(source) };
  return withUserTransaction((tx, userId) => saveOutfit(tx, userId, request));
}
export async function unsaveOutfitAction(outfitId: string) {
  const id = z.uuid().parse(outfitId);
  await withUserTransaction((tx) => unsaveOutfit(tx, id));
}

export async function feedbackAction(itemIds: string[], verdict: 1 | -1, reasons: string[], note = "") {
  const request = {
    itemIds: ids.parse(itemIds), verdict: z.union([z.literal(1), z.literal(-1)]).parse(verdict),
    reasons: z.array(z.string().refine(isFeedbackReason)).max(12).parse(reasons) as FeedbackReason[], note: z.string().trim().max(300).parse(note),
  };
  return withUserTransaction((tx, userId) => giveFeedback(tx, userId, request));
}
export async function rateItemAction(itemId: string, verdict: 1 | -1) {
  const [id, value] = [z.uuid().parse(itemId), z.union([z.literal(1), z.literal(-1)]).parse(verdict)];
  return withUserTransaction((tx, userId) => rateItem(tx, userId, id, value));
}
export async function answerFitAction(innerId: string, outerId: string, fits: boolean) {
  const request = { innerId: z.uuid().parse(innerId), outerId: z.uuid().parse(outerId), fits: z.boolean().parse(fits) };
  await withUserTransaction((tx, userId) => answerFit(tx, userId, request));
}
export async function releaseItemAction(day: "today" | "tomorrow", itemId: string) {
  const request = { choice: choice.parse(day), itemId: z.uuid().parse(itemId) };
  await withUserTransaction((tx, userId) => releaseItem(tx, userId, request));
}

/** Fetches fresh weather without holding a database connection during the request. */
export async function refreshWeatherAction(): Promise<boolean> {
  const target = await withUserTransaction(async (tx, userId) => {
    const { profile } = await loadDayContext(tx, userId, "today");
    return profile.latitude === null ? null : { userId, at: { latitude: profile.latitude, longitude: profile.longitude! } };
  });
  return target ? (await refreshForecast(target.userId, target.at)) !== null : false;
}

export async function searchPlacesAction(query: string) {
  await requireUserId();
  const text = z.string().trim().min(2).max(80).parse(query);
  return searchPlaces(text, await getLocale()).catch(() => null);
}

/** Null whenever the provider is silent, slow or wrong; the local looks do not depend on it. */
export async function aiIdeaAction(day: "today" | "tomorrow", shown: string[][]) {
  const request = { choice: choice.parse(day), shown: z.array(ids).max(4).parse(shown) };
  return findIdea(await requireUserId(), request);
}
