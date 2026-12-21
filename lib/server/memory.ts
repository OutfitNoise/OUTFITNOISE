import "server-only";
import { and, desc, eq, gte, isNull, or } from "drizzle-orm";
import { memories } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";

export const MAX_MEMORIES = 100;

/** The sentences that may go into a prompt: agreed to, switched on and not past their last day. */
export async function activeMemories(tx: Tx, today: string): Promise<string[]> {
  const rows = await tx.select({ text: memories.text }).from(memories)
    .where(and(eq(memories.muted, false), eq(memories.confirmed, true), or(isNull(memories.validUntil), gte(memories.validUntil, today))))
    .orderBy(desc(memories.createdAt)).limit(40);
  return rows.map((r) => r.text);
}
