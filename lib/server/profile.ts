import "server-only";
import { eq } from "drizzle-orm";
import { DEFAULT_LOCALE, type Locale } from "@/i18n/config";
import { requestLocale } from "@/i18n/request";
import { profiles } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { addDays } from "@/lib/domain/day";

export type Profile = typeof profiles.$inferSelect;

/** Creates the profile on first use, in the language of the request. Safe when several requests arrive at once. */
export async function getProfile(tx: Tx, userId: string, locale?: Locale): Promise<Profile> {
  const read = () => tx.select().from(profiles).where(eq(profiles.userId, userId));
  const [existing] = await read();
  if (existing) return existing;
  await tx.insert(profiles).values({ userId, locale: locale ?? (await requestLocale().catch(() => DEFAULT_LOCALE)) }).onConflictDoNothing();
  return (await read())[0];
}

/** Today as the person sees it on their own clock, "YYYY-MM-DD". */
export function localDay(timezone: string, offsetDays = 0, now = new Date()): string {
  const format = (timeZone: string) => addDays(new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(now), offsetDays);
  try {
    return format(timezone);
  } catch {
    return format("Europe/Berlin");
  }
}
