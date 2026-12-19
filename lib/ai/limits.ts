import "server-only";
import { sql } from "drizzle-orm";
import { AiError } from "@/lib/ai/errors";
import { runAsUser } from "@/lib/db/user-transaction";

/** One unit is one action of the user; a format fallback or the single correction is included in it. */
export const AI_LIMITS = {
  analysis: { hour: 200, day: 1000 }, // a whole wardrobe is photographed in one go
  rating: { hour: 20, day: 60 },
  scan: { hour: 20, day: 60 },
  rerank: { hour: 60, day: 300 },
  /** Not a provider call, but the same protection: our server asks a foreign page on behalf of the user. */
  shop: { hour: 60, day: 200 },
  settings: { hour: 40, day: 200 },
} as const;
export type AiBucket = keyof typeof AI_LIMITS;

/** Counts one action and commits before returning, so parallel requests cannot all pass on the same old number. */
export async function consumeAiLimit(userId: string, bucket: AiBucket): Promise<void> {
  const { hour, day } = AI_LIMITS[bucket];
  const hourly = `${bucket}:hour`;
  await runAsUser(userId, async (tx) => {
    const counted = await tx.execute(sql`
      INSERT INTO app.ai_usage AS used (user_id, bucket, window_start, count)
      VALUES (${userId}, ${hourly}, date_trunc('hour', now()), 1),
             (${userId}, ${`${bucket}:day`}, date_trunc('day', now()), 1)
      ON CONFLICT (user_id, bucket, window_start) DO UPDATE SET count = used.count + 1
        WHERE used.count < CASE used.bucket WHEN ${hourly} THEN ${hour}::int ELSE ${day}::int END
      RETURNING bucket`);
    // Rolls back the other window when only one of the two still had room.
    if (counted.rows.length < 2) throw new AiError("limit_reached");
  });
}
