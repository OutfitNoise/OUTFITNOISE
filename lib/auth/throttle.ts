import "server-only";
import { randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { authPool } from "@/lib/db/pools";

/** Fixed window on the Better Auth rate-limit table, for the account paths that Better Auth does not see. */
export async function throttle(action: string, max: number, windowSeconds: number): Promise<boolean> {
  const forwarded = (await headers()).get("x-forwarded-for");
  // The proxy appends the real peer as the last entry; earlier entries are client-supplied.
  const ip = forwarded?.split(",").at(-1)?.trim() || "local";
  const now = Date.now();
  const { rows } = await authPool().query(
    `INSERT INTO auth."rateLimit" (id, key, count, "lastRequest") VALUES ($1, $2, 1, $3)
     ON CONFLICT (key) DO UPDATE SET
       count = CASE WHEN auth."rateLimit"."lastRequest" < $4 THEN 1 ELSE auth."rateLimit".count + 1 END,
       "lastRequest" = CASE WHEN auth."rateLimit"."lastRequest" < $4 THEN $3 ELSE auth."rateLimit"."lastRequest" END
     RETURNING count`,
    [randomUUID(), `app:${action}:${ip}`, now, now - windowSeconds * 1000],
  );
  return rows[0].count <= max;
}
