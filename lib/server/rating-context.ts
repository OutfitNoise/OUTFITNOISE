import "server-only";
import { desc, eq, inArray, isNotNull } from "drizzle-orm";
import { translatorFor } from "@/i18n/translator";
import type { AiGarment, RatingContext } from "@/lib/ai/prompts";
import { chatMessages, outfitFeedback, outfitItems, outfitRatings, wearLog } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { answerReasonLabel, isFeedbackReason, reasonLabel } from "@/lib/domain/feedback";
import { CATEGORIES } from "@/lib/domain/labels";
import { describeLearned } from "@/lib/domain/learned";
import { forAi, toAnswers } from "@/lib/domain/style-profile";
import { weatherLine } from "@/lib/domain/weather";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { DayContext } from "@/lib/server/day-context";
import { activeMemories } from "@/lib/server/memory";

/** Facts for the model are always English; it answers in the language of the person. */
const en = translatorFor("en");

/** What the stylist knows about the person. The server picks it, short and without place, price, name or dates. */
export async function ratingContext(tx: Tx, context: DayContext, occasion: string, options: WardrobeItem[]): Promise<RatingContext> {
  const inWords = async (outfitIds: string[]) => {
    const rows = outfitIds.length ? await tx.select({ outfitId: outfitItems.outfitId, itemId: outfitItems.itemId }).from(outfitItems).where(inArray(outfitItems.outfitId, outfitIds)) : [];
    return new Map(outfitIds.map((id) => [id, rows.flatMap((r) => (r.outfitId === id && context.byId.has(r.itemId) ? [garmentLabel(en, context.byId.get(r.itemId)!)] : [])).join(" + ").slice(0, 300)]));
  };
  const worn = await tx.select({ id: wearLog.outfitId }).from(wearLog).orderBy(desc(wearLog.wornOn)).limit(10);
  const said = await tx.select().from(outfitFeedback).orderBy(desc(outfitFeedback.updatedAt)).limit(15);
  const looks = await inWords([...new Set([...worn.map((w) => w.id), ...said.map((s) => s.outfitId)])]);
  const earlier = await tx.select({ result: outfitRatings.result }).from(outfitRatings).where(eq(outfitRatings.status, "done")).orderBy(desc(outfitRatings.createdAt)).limit(3);
  const answers = [
    ...await tx.select({ feedback: outfitRatings.feedback }).from(outfitRatings).where(isNotNull(outfitRatings.feedback)).orderBy(desc(outfitRatings.createdAt)).limit(3),
    ...await tx.select({ feedback: chatMessages.feedback }).from(chatMessages).where(isNotNull(chatMessages.feedback)).orderBy(desc(chatMessages.createdAt)).limit(3),
  ];
  const why = (reasons: string[], note: string) => { const all = [...reasons, note].filter(Boolean); return all.length ? ` (${all.join(", ")})` : ""; };
  const { learned } = context.search.taste;
  // An opinion about one piece stands at the piece. Only those about other pieces need a sentence.
  const offered = new Set(options.map((g) => `item:${g.id}`));
  const withOpinion = (g: WardrobeItem): AiGarment => { const weight = learned.get(`item:${g.id}`) ?? 0; return Math.abs(weight) < 0.25 ? g : { ...g, opinion: weight > 0 ? "likes" : "dislikes" }; };
  return {
    occasion, options: options.map(withOpinion),
    weather: context.weather ? `today ${weatherLine(en, context.weather)} (Celsius)` : null,
    profile: forAi(en, toAnswers(context.profile)),
    remember: await activeMemories(tx, context.day),
    learned: [...learned].filter(([key, weight]) => Math.abs(weight) >= 0.25 && !offered.has(key)).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 20)
      .flatMap(([key, weight]) => describeLearned(en, { key, weight }, (id) => { const g = context.byId.get(id); return g && garmentLabel(en, g); }) ?? []),
    wardrobe: Object.fromEntries(CATEGORIES.map((c) => [c, context.wardrobe.filter((g) => g.category === c).length])),
    worn: [...new Set(worn.map((w) => looks.get(w.id)!))].filter(Boolean),
    feedback: [
      ...said.filter((s) => looks.get(s.outfitId)).map((s) =>
        `${s.verdict === 1 ? "likes" : "does not like"}${why(s.reasons.filter(isFeedbackReason).map((r) => reasonLabel(en, r)), s.note)}: ${looks.get(s.outfitId)}`),
      ...answers.map(({ feedback }) => `one of your answers was ${feedback!.verdict === 1 ? "helpful" : "not helpful"}${why(feedback!.reasons.map((r) => answerReasonLabel(en, r)), feedback!.note)}`),
    ],
    earlier: earlier.flatMap(({ result }) => (result?.changes[0] ? [result.changes[0].text.slice(0, 200)] : [])),
  };
}
