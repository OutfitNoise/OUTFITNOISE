import "server-only";
import { desc, eq, isNotNull } from "drizzle-orm";
import { translatorFor } from "@/i18n/translator";
import { getUserAiClient } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { readAiSettings } from "@/lib/ai/credentials";
import { rateOutfit } from "@/lib/ai/tasks";
import { itemWears, outfitRatings } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { isOccasion, occasionLabel } from "@/lib/domain/day";
import { checkedRating } from "@/lib/domain/rating";
import { blockOf, checkLook } from "@/lib/domain/rules";
import { createScorer, scoreGarment } from "@/lib/domain/score";
import { slotOf } from "@/lib/domain/types";
import { processPhoto } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { loadDayContext, type DayContext } from "@/lib/server/day-context";
import { toLook } from "@/lib/server/day-view";
import { ratingContext } from "@/lib/server/rating-context";
import { matchGarments } from "@/lib/server/wardrobe-check";

export type RatingRow = typeof outfitRatings.$inferSelect;
const PER_SLOT = 10;
/** Small things change a look most easily, and a person wears several. */
const MAX_ACCESSORIES = 16;

/** Own, free garments that suit the occasion; the model may only swap towards these. */
export function swapOptions(context: DayContext, perSlotLimit = PER_SLOT, accessories = MAX_ACCESSORIES) {
  const scorer = createScorer({ needs: context.needs, taste: context.search.taste, history: context.search.history, pairs: context.pairs });
  const perSlot = new Map<string, number>();
  return context.wardrobe
    .filter((g) => !blockOf(g, context.search.restrictions))
    .map((g) => ({ g, score: scoreGarment(scorer, g, slotOf(g)) }))
    .sort((a, b) => b.score - a.score)
    .filter(({ g }) => {
      const n = perSlot.get(slotOf(g)) ?? 0;
      perSlot.set(slotOf(g), n + 1);
      return n < (slotOf(g) === "accessory" ? accessories : perSlotLimit);
    })
    .map(({ g }) => g);
}

/**
 * The photo only lives in this function unless the person asked to keep it. A repeated request key returns the first
 * answer instead of paying twice.
 */
export async function createRating(
  userId: string, input: { requestKey: string; /** An id of ours or own words. */ occasion: string; note?: string | null; keepPhoto: boolean; photo: Buffer; signal?: AbortSignal },
): Promise<RatingRow> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  const pictures = await processPhoto(input.photo);
  const full = pictures.find((p) => p.variant === "full")!;
  const started = await runAsUser(userId, async (tx) => {
    const context = await loadDayContext(tx, userId, "today");
    const model = (await readAiSettings(tx, userId))?.visionModel ?? "";
    const [created] = await tx.insert(outfitRatings)
      .values({ userId, requestKey: input.requestKey, occasion: input.occasion, note: input.note, providerHost: new URL(client.baseUrl).host, model })
      .onConflictDoNothing().returning();
    if (!created) return null;
    return { id: created.id, ai: await ratingContext(tx, context, [isOccasion(input.occasion) ? occasionLabel(translatorFor("en"), input.occasion) : input.occasion, input.note].filter(Boolean).join(". "), swapOptions(context)) };
  });
  if (!started) return runAsUser(userId, (tx) => byKey(tx, input.requestKey));
  const { id } = started;
  try {
    const answer = await rateOutfit(userId, { image: full.data, context: started.ai, signal: input.signal });
    // Checked against the wardrobe as it is now: a lot can happen while the provider thinks.
    const result = await runAsUser(userId, async (tx) => {
      const now = await loadDayContext(tx, userId, "today");
      const { style } = now.profile;
      const offered = new Set(started.ai.options.map((g) => g.id));
      return checkedRating(answer, {
        free: new Set(now.wardrobe.filter((g) => offered.has(g.id) && !blockOf(g, now.search.restrictions)).map((g) => g.id)),
        wearable: (ids) => {
          const look = toLook(now, ids);
          return !!look && checkLook(look, { garments: now.byId, restrictions: now.search.restrictions, pairs: now.pairs }).length === 0;
        },
        matches: await matchGarments(tx, answer.garments),
        omit: Array.isArray(style.omit) ? (style.omit as string[]) : [], shopping: style.shopping === true,
      });
    });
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

/** What was recorded as worn, by rating. */
export async function wornByRating(tx: Tx): Promise<Map<string, { day: string; itemIds: string[] }>> {
  const worn = new Map<string, { day: string; itemIds: string[] }>();
  for (const { ratingId, itemId, wornOn } of await tx.select().from(itemWears).where(isNotNull(itemWears.ratingId))) {
    const entry = worn.get(ratingId!) ?? { day: wornOn, itemIds: [] };
    entry.itemIds.push(itemId);
    worn.set(ratingId!, entry);
  }
  return worn;
}

export const listRatings = (tx: Tx) =>
  tx.select().from(outfitRatings).where(eq(outfitRatings.status, "done")).orderBy(desc(outfitRatings.createdAt)).limit(50);
