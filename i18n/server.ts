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
import { DEFAULT_APPEARANCE, toAppearance, type Appearance } from "@/themes/registry";

/** What the signed-in person saved, or what the browser says. Read once per page. */
export const getPreferences = cache(async (): Promise<{ locale: Locale; formats: Formats; timeZone: string; /** Null without an account, then the cookie counts. */ appearance: Appearance | null }> => {
  // Without a database the page still has to say something, so a failure here only costs the saved choice.
  const saved = await getSessionUser().then(async (user) => user && (await runAsUser(user.id, (tx) =>
    tx.select({ locale: profiles.locale, formats: profiles.formats, timeZone: profiles.timezone, theme: profiles.themeId, mode: profiles.appearanceMode }).from(profiles).where(eq(profiles.userId, user.id))))[0]).catch(() => null);
  if (!saved) return { locale: await requestLocale(), formats: {}, timeZone: "UTC", appearance: null };
  // An account never sees the look of whoever used this browser before, also when its own theme no longer exists.
  return { locale: resolveLocale({ saved: saved.locale }), formats: saved.formats, timeZone: saved.timeZone, appearance: toAppearance(saved.theme, saved.mode) ?? DEFAULT_APPEARANCE };
});

export const getLocale = async (): Promise<Locale> => (await getPreferences()).locale;
export const getT = async (): Promise<T> => translatorFor(await getLocale());
export const getFormat = async () => formatterFor(await getPreferences());
