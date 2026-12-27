import "server-only";
import { z } from "zod";
import { translatorFor } from "@/i18n/translator";
import { readAiSettings } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { suggestLooks } from "@/lib/ai/tasks";
import { dayPlans } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { occasionLabel, seasonOf } from "@/lib/domain/day";
import { weatherLine } from "@/lib/domain/weather";
import { isByAi } from "@/lib/server/day-page";
import { loadDayContext, type DayContext } from "@/lib/server/day-context";
import { aiLooksOf, buildDayView, lookViolations, type DayView } from "@/lib/server/day-view";
import { pieceSheets } from "@/lib/server/piece-sheets";
import { ratingContext } from "@/lib/server/rating-context";
import { swapOptions } from "@/lib/server/ratings";

export const looksRequestSchema = z.object({ day: z.enum(["today", "tomorrow"]), waiveOuter: z.boolean().default(false), again: z.boolean().default(false) });
type LooksRequest = z.output<typeof looksRequestSchema>;

/** Facts for the model are always English; it answers in the language of the person. */
const en = translatorFor("en");
/** Enough for almost every wardrobe as a whole. Only beyond that the app has to choose what the model gets to see. */
const [PER_SLOT, MAX_ACCESSORIES] = [40, 30];

/** The question behind the looks. If it changes while the provider thinks, the answer belongs to nobody any more. */
const questionOf = ({ day, plan, weather }: DayContext) => JSON.stringify([day, plan.occasion, plan.eveningOccasion, plan.note, plan.pinnedId, plan.manual && weather]);

/** Two tabs, or a page that is opened twice, share one paid answer. */
const running = new Map<string, Promise<DayView>>();

/** Asks the provider without an open transaction, checks its answer against the wardrobe as it is afterwards and keeps it for the day. */
export async function composeLooks(userId: string, request: LooksRequest): Promise<DayView> {
  const before = await runAsUser(userId, async (tx) => {
    // Nothing leaves the server before the person switched this on.
    if (!(await isByAi(tx, userId))) throw new AiError("not_configured");
    const context = await loadDayContext(tx, userId, request.day);
    const { occasion, eveningOccasion, note, pinnedId } = context.plan;
    const options = swapOptions(context, PER_SLOT, MAX_ACCESSORIES);
    const pinned = pinnedId ? context.byId.get(pinnedId) : undefined;
    if (pinned && !options.includes(pinned)) options.push(pinned);
    const words = [occasionLabel(en, occasion), eveningOccasion && `${occasionLabel(en, eveningOccasion)} in the evening`, note].filter(Boolean).join(", ");
    // The piece of the day comes first, so that its picture always goes along.
    options.sort((a, b) => Number(b.id === pinnedId) - Number(a.id === pinnedId));
    const ai = await readAiSettings(tx, userId);
    return { context, options, withPhotos: !!ai?.looksPhotos && !!ai.visionModel, brief: await ratingContext(tx, context, words, options) };
  });
  const { context, options, withPhotos, brief } = before;
  const question = questionOf(context);
  const key = [userId, question, request.waiveOuter, request.again].join("|");
  const work = async (): Promise<DayView> => {
    // Read again now that this request is the only one: another tab may have been faster, and its answer still holds.
    const ready = request.again ? null : await runAsUser(userId, async (tx) => {
      const now = await loadDayContext(tx, userId, request.day);
      return aiLooksOf(now, request.waiveOuter).length > 0 ? buildDayView(tx, now, { byAi: true, waiveOuter: request.waiveOuter }) : null;
    });
    if (ready) return ready;
    const shown = request.again ? aiLooksOf(context, request.waiveOuter).map(({ look }) => look.map((w) => w.itemId)) : [];
    const { sheets, numbers } = withPhotos ? await pieceSheets(userId, options) : { sheets: [], numbers: new Map<string, number>() };
    const looks = await suggestLooks(userId, {
      sheets,
      brief: {
        ...brief, options: brief.options.map((g) => ({ ...g, picture: numbers.get(g.id) })), season: seasonOf(context.day, context.profile.latitude), weather: context.weather ? `${weatherLine(en, context.weather)} (Celsius)` : null, commute: context.needs.commute,
        needsOuter: context.needs.needsOuter && !request.waiveOuter, pinnedId: context.plan.pinnedId, shown,
        neverTogether: context.search.restrictions.pairs.filter((p) => p.relation !== "fits_over").map((p) => [p.itemA, p.itemB]),
      },
      check: (look) => lookViolations(context, look, request.waiveOuter),
      known: new Set(shown.map((ids) => [...ids].sort().join("+"))),
    });
    return runAsUser(userId, async (tx) => {
      const after = await loadDayContext(tx, userId, request.day);
      if (questionOf(after) !== question) return buildDayView(tx, after, { byAi: true });
      const aiLooks = looks.map(({ look, title, reason }) => ({ itemIds: look.map((w) => w.itemId), title, reason }));
      after.plan.aiLooks = aiLooks;
      if (aiLooksOf(after, request.waiveOuter).length === 0) throw new AiError("invalid_output");
      // Fresh looks replace the earlier choice. Without the wish for new ones there was none that still held.
      after.plan.currentLook = null;
      const set = { aiLooks, currentLook: null, updatedAt: new Date() };
      await tx.insert(dayPlans).values({ userId, day: after.day, occasion: after.plan.occasion, ...set })
        .onConflictDoUpdate({ target: [dayPlans.userId, dayPlans.day], set });
      return buildDayView(tx, after, { byAi: true, waiveOuter: request.waiveOuter });
    });
  };
  const mine = running.get(key) ?? work().finally(() => running.delete(key));
  running.set(key, mine);
  return mine;
}
