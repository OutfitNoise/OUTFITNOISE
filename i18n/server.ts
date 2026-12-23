import "server-only";
import { eq } from "drizzle-orm";
import { cache } from "react";
import { resolveLocale, type Locale } from "@/i18n/config";
import { formatterFor, type Formats } from "@/i18n/format";
import { requestLocale } from "@/i18n/request";
import { translatorFor } from "@/i18n/translator";
import type { T } from "@/i18n/types";
import { getSessionUser } from "@/lib/auth/session";
import { profiles } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";

/** What the signed-in person saved, or what the browser says. Read once per page. */
export const getPreferences = cache(async (): Promise<{ locale: Locale; formats: Formats; timeZone: string }> => {
  // Without a database the page still has to say something, so a failure here only costs the saved choice.
  const saved = await getSessionUser().then(async (user) => user && (await runAsUser(user.id, (tx) =>
    tx.select({ locale: profiles.locale, formats: profiles.formats, timeZone: profiles.timezone }).from(profiles).where(eq(profiles.userId, user.id))))[0]).catch(() => null);
  return saved ? { ...saved, locale: resolveLocale({ saved: saved.locale }) } : { locale: await requestLocale(), formats: {}, timeZone: "UTC" };
});

export const getLocale = async (): Promise<Locale> => (await getPreferences()).locale;
export const getT = async (): Promise<T> => translatorFor(await getLocale());
export const getFormat = async () => formatterFor(await getPreferences());
