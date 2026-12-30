import { LOCALES, type Locale } from "@/i18n/config";

/**
 * How numbers, dates and measures are written. Independent of the language: somebody can read English and think in Swiss
 * dates. Only what the person chose is stored; everything else follows the region, and the region follows the language.
 */
export type Formats = {
  region?: string;
  dateOrder?: "dmy" | "mdy" | "ymd";
  hourCycle?: "h23" | "h12";
  units?: "metric" | "imperial";
  temperature?: "celsius" | "fahrenheit";
};
export const REGIONS = ["AT", "AU", "BE", "CA", "CH", "DE", "DK", "ES", "FR", "GB", "IE", "IT", "NL", "NZ", "PL", "SE", "US"] as const;
export type FormatPreferences = { locale: Locale; formats: Formats; timeZone: string };
export type Formatter = ReturnType<typeof formatterFor>;

const IMPERIAL = new Set(["US"]);
const FAHRENHEIT = new Set(["US"]);
const CM_PER_INCH = 2.54, KG_PER_POUND = 0.45359237;

/** "a, b and c" in the language of the sentence around it. */
export const listOf = (t: { locale: Locale }, names: string[]): string =>
  new Intl.ListFormat(`${t.locale}-${LOCALES[t.locale].region}`, { type: "conjunction" }).format(names);

export const countryName = (locale: Locale, code: string): string => new Intl.DisplayNames(locale, { type: "region" }).of(code) ?? code;

/** The names of the languages come from their own entry, so that everybody finds theirs. */
export function formatterFor({ locale, formats = {}, timezone, timeZone = timezone ?? "UTC" }: { locale: string; formats?: Formats; timeZone?: string; timezone?: string }) {
  const language = Object.hasOwn(LOCALES, locale) ? (locale as Locale) : "en";
  const region = formats.region ?? LOCALES[language].region;
  const tag = `${language}-${region}`;
  const units = formats.units ?? (IMPERIAL.has(region) ? "imperial" : "metric");
  const scale = formats.temperature ?? (FAHRENHEIT.has(region) ? "fahrenheit" : "celsius");
  const hourCycle = formats.hourCycle;
  const at = (date: Date | string) => (typeof date === "string" ? new Date(date.length === 10 ? `${date}T12:00:00Z` : date) : date);
  // A plain day such as "2026-12-22" has no time zone and must not move.
  const zone = (date: Date | string) => (typeof date === "string" && date.length === 10 ? "UTC" : timeZone);
  const toUnit = (celsius: number) => (scale === "fahrenheit" ? (celsius * 9) / 5 + 32 : celsius);
  const day = (date: Date | string) => {
    const format = new Intl.DateTimeFormat(tag, { timeZone: zone(date), day: "2-digit", month: "2-digit", year: "numeric" });
    if (!formats.dateOrder) return format.format(at(date));
    const part = Object.fromEntries(format.formatToParts(at(date)).map((p) => [p.type, p.value]));
    const separator = { dmy: language === "de" ? "." : "/", mdy: "/", ymd: "-" }[formats.dateOrder];
    return [...formats.dateOrder].map((c) => part[{ d: "day", m: "month", y: "year" }[c]!]).join(separator);
  };
  const time = (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone, hour: hourCycle === "h12" ? "numeric" : "2-digit", minute: "2-digit", ...(hourCycle && { hourCycle }) }).format(at(date));
  return {
    language, region, tag, units, temperatureUnit: scale, timeZone, day, time,
    /** Celsius as the person reads it, as a whole number without the sign. */
    degrees: (celsius: number) => Math.round(toUnit(celsius)),
    /** What the person typed, back to the Celsius that is stored. */
    toCelsius: (value: number) => (scale === "fahrenheit" ? ((value - 32) * 5) / 9 : value),
    dateTime: (date: Date | string) => `${day(date)}, ${time(date)}`,
    weekday: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), weekday: "long" }).format(at(date)),
    longDay: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), weekday: "long", day: "numeric", month: "long" }).format(at(date)),
    shortDay: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), weekday: "short", day: "numeric", month: "short" }).format(at(date)),
    shortMonthDay: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), day: "numeric", month: "short" }).format(at(date)),
    weekTime: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", ...(hourCycle && { hourCycle }) }).format(at(date)),
    monthDay: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), day: "numeric", month: "long" }).format(at(date)),
    fullDay: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), day: "numeric", month: "long", year: "numeric" }).format(at(date)),
    shortMonth: (date: Date | string) => new Intl.DateTimeFormat(tag, { timeZone: zone(date), month: "short", year: "numeric" }).format(at(date)),
    number: (value: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(tag, options).format(value),
    /** All prices are stored in euro cents. Nothing is converted, because nobody here knows a rate. */
    price: (cents: number, options?: Intl.NumberFormatOptions) => new Intl.NumberFormat(tag, { style: "currency", currency: "EUR", ...options }).format(cents / 100),
    /** Stored centimetres and kilograms in the unit the person uses, and back. */
    measure: (value: number, unit: "cm" | "kg") => {
      const imperial = units === "imperial";
      const shown = imperial ? value / (unit === "cm" ? CM_PER_INCH : KG_PER_POUND) : value;
      return { value: Math.round(shown * 10) / 10, unit: imperial ? (unit === "cm" ? "in" : "lb") : unit } as const;
    },
    fromMeasure: (value: number, unit: "cm" | "kg") => (units === "imperial" ? Math.round(value * (unit === "cm" ? CM_PER_INCH : KG_PER_POUND)) : value),
  };
}
