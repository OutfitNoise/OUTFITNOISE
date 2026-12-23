import type { T } from "@/i18n/types";

export type HourWeather = {
  /** Local wall-clock time at the chosen place, "YYYY-MM-DDTHH:00". */
  time: string;
  temperature: number;
  apparent: number;
  precipitation: number;
  precipitationProbability: number;
  wind: number;
};
export type Forecast = { timezone: string; hours: HourWeather[] };
export type ManualWeather = { morning: number; midday: number; evening: number; rain: boolean; wind: boolean };

export const DAY_PARTS = ["morning", "midday", "evening"] as const;
export type DayPart = (typeof DAY_PARTS)[number];
export type PartWeather = { part: DayPart; feels: number; temperature: number; rain: boolean; windy: boolean };
export type DayWeather = PartWeather[];

const HOURS: Record<DayPart, [from: number, to: number]> = { morning: [6, 10], midday: [11, 16], evening: [17, 22] };
export const RAIN_MM = 0.2;
export const RAIN_PROBABILITY = 50;
export const WIND_KMH = 35;

const isWet = (h: HourWeather) =>
  h.precipitation >= RAIN_MM || (h.precipitationProbability >= RAIN_PROBABILITY && h.precipitation > 0);

/** Null when the forecast does not cover every part of the day. No guessing from neighbouring days. */
export function dayWeather(forecast: Forecast, day: string): DayWeather | null {
  const parts = DAY_PARTS.map((part): PartWeather | null => {
    const [from, to] = HOURS[part];
    const hours = forecast.hours.filter((h) => h.time.startsWith(day) && +h.time.slice(11, 13) >= from && +h.time.slice(11, 13) <= to);
    if (hours.length === 0) return null;
    // Morning and evening are short trips outside, so the cold end counts. Midday uses the warmest hour.
    const pick = part === "midday" ? Math.max : Math.min;
    return {
      part,
      feels: pick(...hours.map((h) => h.apparent)),
      temperature: pick(...hours.map((h) => h.temperature)),
      rain: hours.some(isWet),
      windy: hours.some((h) => h.wind >= WIND_KMH),
    };
  });
  return parts.every((p) => p !== null) ? (parts as DayWeather) : null;
}

export function manualDayWeather(manual: ManualWeather): DayWeather {
  return DAY_PARTS.map((part) => ({
    part,
    feels: manual[part],
    temperature: manual[part],
    rain: manual.rain && part !== "midday",
    windy: manual.wind,
  }));
}

/** `degrees` turns Celsius into what the person reads. */
export function weatherLine(t: T, weather: DayWeather, degrees: (celsius: number) => number = Math.round): string {
  const [morning, midday] = weather;
  return t("day.weather.line", {
    morning: degrees(morning.temperature), midday: degrees(midday.temperature),
    sky: morning.rain ? "rain" : morning.windy ? "wind" : "none", later: String(!morning.rain && weather.some((p) => p.rain)),
  });
}
