import "server-only";
import { desc, eq } from "drizzle-orm";
import type { RatingContext } from "@/lib/ai/prompts";
import { outfitFeedback, outfitItems, outfitRatings, wearLog } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { FEEDBACK_REASONS, isFeedbackReason } from "@/lib/domain/feedback";
import { CATEGORIES } from "@/lib/domain/labels";
import { describeLearned } from "@/lib/domain/learned";
import { forAi, toAnswers } from "@/lib/domain/style-profile";
import { weatherLine } from "@/lib/domain/weather";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { DayContext } from "@/lib/server/day-context";
import { activeMemories } from "@/lib/server/memory";

/** What the stylist knows about the person. The server picks it, short and without place, price, name or dates. */
export async function ratingContext(tx: Tx, context: DayContext, occasion: string, options: WardrobeItem[]): Promise<RatingContext> {
  const inWords = async (outfitIds: string[]) => {
    const words = new Map<string, string>();
    for (const id of outfitIds) {
      const rows = await tx.select({ itemId: outfitItems.itemId }).from(outfitItems).where(eq(outfitItems.outfitId, id));
      words.set(id, rows.flatMap((r) => (context.byId.has(r.itemId) ? [garmentLabel(context.byId.get(r.itemId)!)] : [])).join(" + ").slice(0, 300));
    }
    return words;
  };
  const worn = await tx.select({ id: wearLog.outfitId }).from(wearLog).orderBy(desc(wearLog.wornOn)).limit(5);
  const said = await tx.select().from(outfitFeedback).orderBy(desc(outfitFeedback.updatedAt)).limit(6);
  const looks = await inWords([...new Set([...worn.map((w) => w.id), ...said.map((s) => s.outfitId)])]);
  const earlier = await tx.select({ result: outfitRatings.result }).from(outfitRatings).where(eq(outfitRatings.status, "done")).orderBy(desc(outfitRatings.createdAt)).limit(3);
  return {
    occasion, options,
    weather: context.weather ? `heute ${weatherLine(context.weather)}` : null,
    profile: forAi(toAnswers(context.profile)),
    remember: await activeMemories(tx, context.day),
    learned: [...context.search.taste.learned].filter(([, weight]) => Math.abs(weight) >= 0.25).slice(0, 12).map(([key, weight]) => describeLearned({ key, weight })),
    wardrobe: Object.fromEntries(CATEGORIES.map((c) => [c.label, context.wardrobe.filter((g) => g.category === c.value).length])),
    worn: [...new Set(worn.map((w) => looks.get(w.id)!))].filter(Boolean),
    feedback: said.filter((s) => looks.get(s.outfitId)).map((s) =>
      `${s.verdict === 1 ? "gefällt" : "gefällt nicht"}${s.reasons.length ? ` (${s.reasons.filter(isFeedbackReason).map((r) => FEEDBACK_REASONS[r].label).join(", ")})` : ""}: ${looks.get(s.outfitId)}`),
    earlier: earlier.flatMap(({ result }) => (result?.changes[0] ? [result.changes[0].text.slice(0, 200)] : [])),
  };
}
