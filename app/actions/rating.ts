"use server";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { sightings } from "@/lib/db/schema";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { decide, decisionSchema, type Decision } from "@/lib/server/wardrobe-check";

export async function decideAction(input: Decision): Promise<boolean> {
  const decision = decisionSchema.parse(input);
  return withUserTransaction((tx, userId) => decide(tx, userId, decision));
}
/** Takes back "Nie wieder fragen". */
export async function forgetIgnoredAction(id: string) {
  const which = z.uuid().parse(id);
  await withUserTransaction((tx) => tx.delete(sightings).where(and(eq(sightings.id, which), eq(sightings.verdict, "ignore"))));
}
