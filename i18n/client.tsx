"use client";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { IntlProvider, useLocale, useTranslations } from "use-intl/react";
import type { Locale } from "@/i18n/config";
import { formatterFor, type FormatPreferences, type Formatter } from "@/i18n/format";
import type { T } from "@/i18n/types";

type Messages = Record<string, unknown>;
const Loaded = createContext<Messages>({});
const Preferences = createContext<FormatPreferences>({ locale: "en", formats: {}, timeZone: "UTC" });

/** Hands messages and formats to the components below, on top of what an outer layout already gave. Use `Localized` on the server. */
export function MessagesProvider({ preferences, messages, children }: { preferences: FormatPreferences; messages: Messages; children: ReactNode }) {
  const outer = useContext(Loaded);
  const all = useMemo(() => ({ ...outer, ...messages }), [outer, messages]);
  return (
    <Loaded.Provider value={all}>
      <Preferences.Provider value={preferences}>
        <IntlProvider locale={preferences.locale} messages={all as never} timeZone={preferences.timeZone}>{children}</IntlProvider>
      </Preferences.Provider>
    </Loaded.Provider>
  );
}

/** The translator for client components: the same complete keys as `getT()` on the server. */
export function useT(): T {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  return Object.assign(t, { locale }) as unknown as T;
}

/** Dates, numbers, prices and measures as this person reads them. */
export function useFormat(): Formatter {
  const preferences = useContext(Preferences);
  return useMemo(() => formatterFor(preferences), [preferences]);
}
