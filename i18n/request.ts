import "server-only";
import { cookies, headers } from "next/headers";
import { LOCALE_COOKIE, LOCALE_HINT_HEADER, resolveLocale, type Locale } from "@/i18n/config";

/** Without an account: the cookie of the language switcher, the language of an invitation link, the browser, English. */
export async function requestLocale(): Promise<Locale> {
  const [jar, sent] = [await cookies(), await headers()];
  return resolveLocale({ cookie: jar.get(LOCALE_COOKIE)?.value ?? sent.get(LOCALE_HINT_HEADER), acceptLanguage: sent.get("accept-language") });
}
