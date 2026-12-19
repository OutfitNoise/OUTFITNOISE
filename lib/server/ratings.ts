import "server-only";
import { desc, eq } from "drizzle-orm";
import { getUserAiClient } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { readAiSettings } from "@/lib/ai/credentials";
import { rateOutfit } from "@/lib/ai/tasks";
import { outfitRatings } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { OCCASIONS, type OccasionId } from "@/lib/domain/day";
import { blockOf } from "@/lib/domain/rules";
import { createScorer, scoreGarment } from "@/lib/domain/score";
import { slotOf } from "@/lib/domain/types";
import { processPhoto } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { loadDayContext, type DayContext } from "@/lib/server/day-context";

export type RatingRow = typeof outfitRatings.$inferSelect;
const PER_SLOT = 10;

/** Own, free garments that suit the occasion; the model may only swap towards these. */
export function swapOptions(context: DayContext) {
  const scorer = createScorer({ needs: context.needs, taste: context.search.taste, history: context.search.history, pairs: context.pairs });
  const perSlot = new Map<string, number>();
  return context.wardrobe
    .filter((g) => !blockOf(g, context.search.restrictions))
    .map((g) => ({ g, score: scoreGarment(scorer, g, slotOf(g)) }))
    .sort((a, b) => b.score - a.score)
    .filter(({ g }) => {
      const n = perSlot.get(slotOf(g)) ?? 0;
      perSlot.set(slotOf(g), n + 1);
      return n < PER_SLOT;
    })
    .map(({ g }) => g);
}

/**
 * The photo only lives in this function unless the person asked to keep it. A repeated request key returns the first
 * answer instead of paying twice.
 */
export async function createRating(
  userId: string, input: { requestKey: string; occasion: OccasionId; keepPhoto: boolean; photo: Buffer },
): Promise<RatingRow> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  const pictures = await processPhoto(input.photo);
  const full = pictures.find((p) => p.variant === "full")!;
  const started = await runAsUser(userId, async (tx) => {
    const context = await loadDayContext(tx, userId, "today");
    const model = (await readAiSettings(tx, userId))?.visionModel ?? "";
    const [created] = await tx.insert(outfitRatings)
      .values({ userId, requestKey: input.requestKey, occasion: input.occasion, providerHost: new URL(client.baseUrl).host, model })
      .onConflictDoNothing().returning();
    return { created, options: swapOptions(context) };
  });
  if (!started.created) return runAsUser(userId, (tx) => byKey(tx, input.requestKey));
  const { id } = started.created;
  try {
    const result = await rateOutfit(userId, { image: full.data, occasion: OCCASIONS[input.occasion].label, options: started.options });
    const finish = (tx: Tx, photoStored: boolean) =>
      tx.update(outfitRatings).set({ status: "done", result, photoStored }).where(eq(outfitRatings.id, id));
    if (input.keepPhoto) {
      await storePictures(userId, pictures, async (tx) => {
        await finish(tx, true);
        return { owner: { ratingId: id }, result: null };
      });
    } else await runAsUser(userId, (tx) => finish(tx, false));
  } catch (error) {
    const code = error instanceof AiError ? error.code : "provider_error";
    await runAsUser(userId, (tx) => tx.update(outfitRatings).set({ status: "failed", errorCode: code }).where(eq(outfitRatings.id, id)));
    throw error;
  }
  return runAsUser(userId, (tx) => byKey(tx, input.requestKey));
}

async function byKey(tx: Tx, requestKey: string): Promise<RatingRow> {
  return (await tx.select().from(outfitRatings).where(eq(outfitRatings.requestKey, requestKey)))[0];
}

export const listRatings = (tx: Tx) =>
  tx.select().from(outfitRatings).where(eq(outfitRatings.status, "done")).orderBy(desc(outfitRatings.createdAt)).limit(50);
