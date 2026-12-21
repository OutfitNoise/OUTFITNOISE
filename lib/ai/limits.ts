import "server-only";
import { sql } from "drizzle-orm";
import { AiError } from "@/lib/ai/errors";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";

/** One unit is one action of the user; a format fallback or the single correction is included in it. */
export const AI_LIMITS = {
  analysis: { hour: 200, day: 1000 }, // a whole wardrobe is photographed in one go
  rating: { hour: 20, day: 60 },
  scan: { hour: 20, day: 60 },
  /** The second look at unclear garments, at most one per rating. */
  compare: { hour: 20, day: 60 },
  /** Web searches cost extra at the provider. */
  search: { hour: 20, day: 60 },
  /** Edited pictures cost more than anything else. */
  cutout: { hour: 15, day: 40 },
  /** No provider call: our server fetches and decodes pictures. */
  pictures: { hour: 120, day: 500 },
  inspiration: { hour: 10, day: 30 },
  chat: { hour: 60, day: 250 },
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

/** Adds to the day's count. Bookkeeping only: a failure here must not cost the person an answer they paid for. */
export async function recordTokens(userId: string, input: number, output: number, searches = 0): Promise<void> {
  await runAsUser(userId, (tx) => tx.execute(sql`
    INSERT INTO app.ai_usage AS used (user_id, bucket, window_start, count)
    VALUES (${userId}, 'tokens:in', date_trunc('day', now()), ${Math.round(input)}::int), (${userId}, 'tokens:out', date_trunc('day', now()), ${Math.round(output)}::int),
      (${userId}, 'searches', date_trunc('day', now()), ${Math.round(searches)}::int)
    ON CONFLICT (user_id, bucket, window_start) DO UPDATE SET count = least(used.count::bigint + excluded.count, 2000000000)::int`))
    .catch((error) => console.error("token count failed", { code: (error as { code?: string }).code }));
}

/** Tokens and web searches of the last 30 days as the provider reported them. */
export async function tokensUsed(tx: Tx): Promise<{ input: number; output: number; searches: number }> {
  const { rows } = await tx.execute<{ bucket: string; sum: string }>(sql`
    SELECT bucket, sum(count)::text AS sum FROM app.ai_usage WHERE bucket IN ('tokens:in', 'tokens:out', 'searches') AND window_start > now() - interval '30 days' GROUP BY bucket`);
  const of = (bucket: string) => Number(rows.find((r) => r.bucket === bucket)?.sum ?? 0);
  return { input: of("tokens:in"), output: of("tokens:out"), searches: of("searches") };
}
