"use server";
import { eq, and } from "drizzle-orm";
import { z } from "zod";
import { sightings } from "@/lib/db/schema";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { decide, decisionSchema, recordWorn, wornSchema, type Decision, type Worn } from "@/lib/server/wardrobe-check";

export async function decideAction(input: Decision): Promise<boolean> {
  const decision = decisionSchema.parse(input);
  return withUserTransaction((tx, userId) => decide(tx, userId, decision));
}
/** Only called after the person confirmed garments and day. */
export async function recordWornAction(input: Worn): Promise<boolean> {
  const worn = wornSchema.parse(input);
  return withUserTransaction((tx, userId) => recordWorn(tx, userId, worn));
}
/** Takes back "Never ask again". */
export async function forgetIgnoredAction(id: string) {
  const which = z.uuid().parse(id);
  await withUserTransaction((tx) => tx.delete(sightings).where(and(eq(sightings.id, which), eq(sightings.verdict, "ignore"))));
}
