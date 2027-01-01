import type { T } from "@/i18n/types";
import type { Season } from "@/lib/domain/types";
import type { DayWeather } from "@/lib/domain/weather";

export const OCCASIONS = {
  casual: { formality: 2 },
  work: { formality: 3 },
  client: { formality: 4 },
  culture: { formality: 3 },
  dinner: { formality: 3.5 },
  celebration: { formality: 4.5 },
  sport: { formality: 1 },
} as const;
export type OccasionId = keyof typeof OCCASIONS;
export const OCCASION_IDS = Object.keys(OCCASIONS) as OccasionId[];
export const occasionLabel = (t: T, id: OccasionId): string => t(`vocabulary.occasions.${id}`);
export const isOccasion = (value: string): value is OccasionId => Object.hasOwn(OCCASIONS, value);

/** A calendar day, "YYYY-MM-DD". */
export type IsoDay = `${number}-${number}-${number}`;
/** So many days can be planned, today included. */
export const WEEK_DAYS = 7;
/** Counts in calendar days, so a day of 23 or 25 hours is one day like every other. */
export const addDays = (day: string, count: number): IsoDay =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 86_400_000).toISOString().slice(0, 10) as IsoDay;
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
export const isIsoDay = (value: unknown): value is IsoDay =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && addDays(value, 0) === value;
/** Where the look of a day is. Today and tomorrow have their own address, a day that is over has none. */
export const addressOf = (day: string, ahead: number): string | null => (ahead < 0 ? null : ahead === 0 ? "/" : ahead === 1 ? "/?tag=morgen" : `/?tag=${day}`);
/** Monday is 0. */
export const weekdayOf = (day: string): number => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;

export type Commute = "bike" | "walk" | "transit" | "car";

/** Everything about the day that influences the choice. Built once, then passed around unchanged. */
export type DayNeeds = {
  occasion: OccasionId;
  eveningOccasion: OccasionId | null;
  /** Formality the whole look should serve. With an evening plan it sits between both. */
  formality: number;
  commute: Commute;
  weather: DayWeather | null;
  wet: boolean;
  /** Wished total insulation with and without the outer layer, on the scale of garmentWarmth sums. */
  warmthOutside: number | null;
  warmthInside: number | null;
};

/** Meteorological season of a day ("YYYY-MM-DD"). Without a place, the northern half of the earth is assumed. */
export function seasonOf(day: string, latitude: number | null): Season {
  const quarter = Math.floor((Number(day.slice(5, 7)) % 12) / 3);
  return (["winter", "spring", "summer", "autumn"] as const)[(quarter + (latitude !== null && latitude < 0 ? 2 : 0)) % 4];
}

/** Degrees indoors. */
export const ROOM = 20;
/** Rough clothing demand: 24° wants a T-shirt and trousers (≈3), 0° wants about 11 points. */
export const warmthFor = (feels: number) => Math.min(12, Math.max(2, 3 + (24 - feels) / 3));

export function planDay(input: {
  occasion: OccasionId;
  eveningOccasion?: OccasionId | null;
  commute: Commute;
  weather: DayWeather | null;
  /** Learned: negative means "I get warm easily". */
  warmthOffset?: number;
}): DayNeeds {
  const { weather } = input;
  const day = OCCASIONS[input.occasion].formality;
  const evening = input.eveningOccasion ? OCCASIONS[input.eveningOccasion].formality : day;
  const offset = input.warmthOffset ?? 0;
  const coldest = weather ? Math.min(...weather.map((p) => p.feels)) : null;
  const wet = weather?.some((p) => p.rain) ?? false;
  return {
    occasion: input.occasion,
    eveningOccasion: input.eveningOccasion ?? null,
    formality: day * 0.6 + evening * 0.4,
    commute: input.commute,
    weather,
    wet,
    warmthOutside: coldest === null ? null : warmthFor(coldest) + offset,
    // Indoors counts as a heated room, or as the midday temperature when it is warmer than that.
    warmthInside: weather ? warmthFor(Math.max(ROOM, weather[1].feels)) + offset : null,
  };
}
