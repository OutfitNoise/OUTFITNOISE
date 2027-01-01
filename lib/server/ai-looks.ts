import "server-only";
import { z } from "zod";
import { translatorFor } from "@/i18n/translator";
import { readAiSettings } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import type { LooksBrief } from "@/lib/ai/prompts";
import { suggestLooks, type RankedLook } from "@/lib/ai/tasks";
import { dayPlans } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { isIsoDay, occasionLabel, seasonOf, type IsoDay } from "@/lib/domain/day";
import { checkLook, type Violation } from "@/lib/domain/rules";
import { complete, joinable } from "@/lib/domain/search";
import { comboKey, type Look } from "@/lib/domain/types";
import { weatherLine } from "@/lib/domain/weather";
import { isByAi } from "@/lib/server/day-page";
import { loadDayContext, type DayContext } from "@/lib/server/day-context";
import { aiLooksOf, buildDayView, lookView, lookViolations, type DayView, type LookView } from "@/lib/server/day-view";
import { live, shared, type Step } from "@/lib/server/live";
import { mostSheets, pieceSheets } from "@/lib/server/piece-sheets";
import { ratingContext } from "@/lib/server/rating-context";
import { swapOptions } from "@/lib/server/ratings";
import type { WardrobeItem } from "@/lib/server/wardrobe";

export const looksRequestSchema = z.object({ day: z.union([z.enum(["today", "tomorrow"]), z.custom<IsoDay>(isIsoDay)]), again: z.boolean().default(false) });
type LooksRequest = z.output<typeof looksRequestSchema>;

const outfit = z.array(z.uuid()).min(1).max(12);
/** `itemIds`: what the person laid out. `shown`: outfits they already saw and want no more. `withoutAi`: the way out when the provider does not answer. */
export const completeRequestSchema = z.object({ itemIds: outfit, shown: z.array(outfit).max(20).default([]), withoutAi: z.boolean().default(false) });
type CompleteRequest = z.output<typeof completeRequestSchema>;
export type Idea = { itemIds: string[]; title: string | null; reason: string };
export type Completion = { looks: Idea[]; byAi: boolean };
const ideaOf = ({ look, title, reason }: RankedLook) => ({ itemIds: look.map((w) => w.itemId), title, reason });

/** Facts for the model are always English; it answers in the language of the person. */
const en = translatorFor("en");
/** Enough for almost every wardrobe as a whole. Only beyond that the app has to choose what the model gets to see. */
const [PER_SLOT, MAX_ACCESSORIES] = [40, 30];
/** What the model gets to choose from on a day. */
export const optionsOf = (context: DayContext) => swapOptions(context, PER_SLOT, MAX_ACCESSORIES);
/** What a day is about, as the model reads it: the name of the event, the occasion and the note. */
export const occasionInWords = ({ plan: { event, occasion, eveningOccasion, note } }: DayContext) =>
  [event, occasionLabel(en, occasion), eveningOccasion && `${occasionLabel(en, eveningOccasion)} in the evening`, note].filter(Boolean).join(", ");
export const weatherInWords = ({ weather }: DayContext) => (weather ? `${weatherLine(en, weather)} (Celsius)` : null);
export const neverTogether = ({ search }: DayContext) => search.restrictions.pairs.filter((p) => p.relation !== "fits_over").map((p) => [p.itemA, p.itemB]);
/** So many pictures may go along. None before the person allowed it. */
export async function sheetsAllowed(tx: Tx, userId: string): Promise<number> {
  const ai = await readAiSettings(tx, userId);
  return ai?.looksPhotos && ai.visionModel ? mostSheets(ai.baseUrl) : 0;
}

/** The question behind the looks. If it changes while the provider thinks, the answer belongs to nobody any more. */
export const questionOf = ({ day, plan, weather }: DayContext) => JSON.stringify([day, plan.event, plan.occasion, plan.eveningOccasion, plan.note, plan.pinnedId, plan.manual && weather]);

/** What the model gets to know. `pinned` comes first, so that its pictures always go along. */
async function prepare(tx: Tx, userId: string, context: DayContext, options: WardrobeItem[], pinned: string[]) {
  const first = pinned.map((id) => context.byId.get(id)!);
  const pieces = [...first, ...options.filter((g) => !pinned.includes(g.id))];
  return {
    pieces, sheetsAllowed: await sheetsAllowed(tx, userId),
    brief: {
      ...(await ratingContext(tx, context, occasionInWords(context), pieces)), pinned, season: seasonOf(context.day, context.latitude),
      weather: weatherInWords(context), commute: context.needs.commute, neverTogether: neverTogether(context),
    },
  };
}

type Question = Pick<LooksBrief, "shown" | "completes"> & { check: (look: Look) => Violation[]; /** Looks that would be no news. */ known: string[][] };
/** `started`: when the person asked. The line in the log tells where the time went, without a word about the person or the pieces. */
async function ask(userId: string, started: number, { pieces, sheetsAllowed, brief }: Awaited<ReturnType<typeof prepare>>, { check, known, ...question }: Question, tell: (look: RankedLook) => void) {
  const since = () => Math.round(performance.now() - started);
  const preparedMs = since();
  const { sheets, numbers } = await pieceSheets(userId, pieces, sheetsAllowed);
  const picturesMs = since() - preparedMs;
  let firstLookMs: number | undefined;
  const looks = await suggestLooks(userId, {
    sheets, check, known: new Set(known.map(comboKey)),
    brief: { ...brief, ...question, options: brief.options.map((g) => ({ ...g, picture: numbers.get(g.id) })) },
    onLook(look) { firstLookMs ??= since(); tell(look); },
  });
  console.info("looks ready", { ms: since(), firstLookMs, preparedMs, picturesMs, sheets: sheets.length, pieces: pieces.length, looks: looks.length });
  return looks;
}

/**
 * Finishes an outfit the person has begun, for the day as it is planned. Nothing is stored. The laid out pieces stay whatever
 * their state is, because an outfit may also be saved for later; everything that joins them has to be free.
 */
export async function* completeLook(userId: string, request: CompleteRequest): AsyncGenerator<Step<Idea, Completion>> {
  const started = performance.now();
  const laidOut = new Set(request.itemIds);
  const problemsIn = (context: DayContext) => (look: Look): Violation[] => [
    ...checkLook(look, { garments: context.byId, restrictions: context.search.restrictions, pairs: context.pairs }).filter((v) => v.kind !== "blocked" || !laidOut.has(v.itemId)),
    ...[...laidOut].filter((id) => !look.some((w) => w.itemId === id)).map((itemId) => ({ kind: "pinned_missing" as const, itemId })),
  ];
  const nothing = (byAi: boolean) => ({ done: { byAi, looks: [] } as Completion });
  const before = await runAsUser(userId, async (tx) => {
    const context = await loadDayContext(tx, userId, "today");
    const laid = [...laidOut].flatMap((id) => context.byId.get(id) ?? []);
    if (laid.length < laidOut.size) return nothing(false);
    const byAi = !request.withoutAi && await isByAi(tx, userId);
    if (!byAi) {
      const looks = complete(context.search, laidOut).map((look) => {
        const [best] = lookView(context, look, "idea").notes.reasons;
        return { itemIds: look.map((w) => w.itemId), title: null, reason: best?.text ?? "" };
      });
      return { done: { byAi, looks } as Completion };
    }
    const options = joinable(optionsOf(context), laid, context.pairs);
    // Nothing is left to add, so there is nothing to pay for either.
    if (options.length === 0) return nothing(byAi);
    return { context, prepared: await prepare(tx, userId, context, options, [...laidOut]) };
  });
  if ("done" in before) return yield before;
  yield* live<Idea, Completion>(async (tell) => {
    const looks = await ask(userId, started, before.prepared, {
      completes: true, shown: request.shown, known: [...request.shown, request.itemIds], check: problemsIn(before.context),
    }, (look) => tell(ideaOf(look)));
    // A lot can happen while the provider thinks.
    const check = problemsIn(await runAsUser(userId, (tx) => loadDayContext(tx, userId, "today")));
    return { byAi: true, looks: looks.filter(({ look }) => check(look).length === 0).map(ideaOf) };
  }).follow();
}

/** Asks the provider without an open transaction, checks its answer against the wardrobe as it is afterwards and keeps it for the day. */
export async function* composeLooks(userId: string, request: LooksRequest): AsyncGenerator<Step<LookView, DayView>> {
  const started = performance.now();
  const before = await runAsUser(userId, async (tx) => {
    // Nothing leaves the server before the person switched this on.
    if (!(await isByAi(tx, userId))) throw new AiError("not_configured");
    const context = await loadDayContext(tx, userId, request.day);
    const { pinnedId } = context.plan;
    const pinned = pinnedId && context.byId.has(pinnedId) ? [pinnedId] : [];
    return { context, prepared: await prepare(tx, userId, context, optionsOf(context), pinned) };
  });
  const { context, prepared } = before;
  const question = questionOf(context);
  const key = ["day", userId, question, request.again].join("|");
  const work = async (tell: (look: LookView) => void): Promise<DayView> => {
    // Read again now that this request is the only one: another tab may have been faster, and its answer still holds.
    const ready = request.again ? null : await runAsUser(userId, async (tx) => {
      const now = await loadDayContext(tx, userId, request.day);
      return aiLooksOf(now).length > 0 ? buildDayView(tx, now, { byAi: true }) : null;
    });
    if (ready) return ready;
    const shown = request.again ? aiLooksOf(context).map(({ look }) => look.map((w) => w.itemId)) : [];
    const looks = await ask(userId, started, prepared, {
      shown, known: shown, check: (look) => lookViolations(context, look),
    }, ({ look, ...idea }) => tell(lookView(context, look, "idea", idea)));
    return runAsUser(userId, async (tx) => {
      const after = await loadDayContext(tx, userId, request.day);
      if (questionOf(after) !== question) return buildDayView(tx, after, { byAi: true });
      const aiLooks = looks.map(ideaOf);
      after.plan.aiLooks = aiLooks;
      if (aiLooksOf(after).length === 0) throw new AiError("invalid_output");
      // Fresh looks replace the earlier choice, but not one for an event, and not one the person made while the others were still on their way.
      if (!after.plan.event && JSON.stringify(after.plan.currentLook) === JSON.stringify(context.plan.currentLook)) after.plan.currentLook = null;
      after.plan.plannedLook = null;
      const set = { aiLooks, currentLook: after.plan.currentLook, plannedLook: null, updatedAt: new Date() };
      await tx.insert(dayPlans).values({ userId, day: after.day, occasion: after.plan.ownOccasion, ...set })
        .onConflictDoUpdate({ target: [dayPlans.userId, dayPlans.day], set });
      return buildDayView(tx, after, { byAi: true });
    });
  };
  yield* shared(key, work);
}
