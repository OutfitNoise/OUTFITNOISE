import "server-only";
import { FALLBACK_LOCALE, type Locale } from "@/i18n/config";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

// Whoever imports this file carries every text of every language, so it never reaches a browser. Components get theirs through `Localized`.
/** English is the source: its keys are the type of every translation. */
export type Messages = typeof en;
export type Namespace = keyof Messages;
export const TRANSLATIONS: Record<Locale, Messages> = { en, de };

type Tree = { [key: string]: string | Tree };
/** A missing translation falls back to English instead of an empty place. CI does not let one through. */
function withFallback(own: Tree, fallback: Tree): Tree {
  return Object.fromEntries(Object.entries(fallback).map(([key, value]) => [key, typeof value === "string" ? own[key] || value : withFallback((own[key] ?? {}) as Tree, value)]));
}
const complete = new Map<Locale, Messages>();
export function messagesOf(locale: Locale): Messages {
  let messages = complete.get(locale);
  if (!messages) complete.set(locale, (messages = withFallback(TRANSLATIONS[locale], TRANSLATIONS[FALLBACK_LOCALE]) as Messages));
  return messages;
}

/** Only what the components below need travels to the browser. */
export const pickMessages = (locale: Locale, namespaces: readonly Namespace[]): Partial<Messages> => {
  const messages = messagesOf(locale);
  return Object.fromEntries(namespaces.map((name) => [name, messages[name]]));
};
