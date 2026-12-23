import { createTranslator } from "use-intl/core";
import type { Locale } from "@/i18n/config";
import { messagesOf, type Messages } from "@/i18n/messages";
import type { T } from "@/i18n/types";

const made = new Map<Locale, T>();
/** One translator per language, for everything that runs on the server. */
export function translatorFor(locale: Locale): T {
  const known = made.get(locale);
  if (known) return known;
  const t = Object.assign(createTranslator<Messages>({ locale, messages: messagesOf(locale), timeZone: "UTC" }), { locale }) as T;
  made.set(locale, t);
  return t;
}
