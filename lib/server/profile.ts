import "server-only";
import { eq } from "drizzle-orm";
import { profiles } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";

export type Profile = typeof profiles.$inferSelect;

/** Creates the profile on first use. Safe when several requests arrive at once. */
export async function getProfile(tx: Tx, userId: string): Promise<Profile> {
  const read = () => tx.select().from(profiles).where(eq(profiles.userId, userId));
  const [existing] = await read();
  if (existing) return existing;
  await tx.insert(profiles).values({ userId }).onConflictDoNothing();
  return (await read())[0];
}

/** Today as the person sees it on their own clock, "YYYY-MM-DD". */
export function localDay(timezone: string, offsetDays = 0, now = new Date()): string {
  const date = new Date(now.getTime() + offsetDays * 86_400_000);
  const format = (timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(date);
  try {
    return format(timezone);
  } catch {
    return format("Europe/Berlin");
  }
}
