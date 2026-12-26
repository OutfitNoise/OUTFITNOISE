/** Everything that depends on which languages exist starts here. See docs/development/internationalization.md for adding one. */
export const LOCALES = {
  en: { name: "English", nativeName: "English", dir: "ltr", region: "GB" },
  de: { name: "German", nativeName: "Deutsch", dir: "ltr", region: "DE" },
} as const satisfies Record<string, { name: string; nativeName: string; dir: "ltr" | "rtl"; /** Formats when the person chose no region. */ region: string }>;
export type Locale = keyof typeof LOCALES;

export const DEFAULT_LOCALE: Locale = "en";
/** Fills in when a translation is missing. English is the canonical source. */
export const FALLBACK_LOCALE: Locale = "en";
export const LOCALE_LIST = Object.keys(LOCALES) as Locale[];
export const LOCALE_COOKIE = "outfitnoise-locale";
/** Where the browser keeps the language for the offline page. The cookie is not readable for scripts. */
export const LOCALE_CACHE = "outfitnoise-locale";
/** Set by proxy.ts from "?lang=", which invitation links carry. */
export const LOCALE_HINT_HEADER = "x-locale-hint";

export const isLocale = (value: unknown): value is Locale => typeof value === "string" && Object.hasOwn(LOCALES, value);

/** "de-AT" finds German, "en-GB" finds English. Null when the language does not exist here. */
export function matchLocale(tag: string | null | undefined): Locale | null {
  const language = tag?.trim().toLowerCase().split(/[-_]/)[0];
  return isLocale(language) ? language : null;
}

/** The first supported language of an Accept-Language header, by weight. */
export function fromAcceptLanguage(header: string | null | undefined): Locale | null {
  const wanted = (header ?? "").slice(0, 500).split(",").map((part, order) => {
    const [tag, ...parameters] = part.split(";");
    const q = Number(parameters.find((p) => p.trim().startsWith("q="))?.trim().slice(2) ?? 1);
    return { tag, order, q: Number.isFinite(q) ? q : 0 };
  }).filter((w) => w.q > 0).sort((a, b) => b.q - a.q || a.order - b.order);
  for (const { tag } of wanted) {
    const locale = matchLocale(tag);
    if (locale) return locale;
  }
  return null;
}

/** Saved choice, cookie, browser, English. */
export const resolveLocale = (from: { saved?: string | null; cookie?: string | null; acceptLanguage?: string | null }): Locale =>
  matchLocale(from.saved) ?? matchLocale(from.cookie) ?? fromAcceptLanguage(from.acceptLanguage) ?? DEFAULT_LOCALE;
