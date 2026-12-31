import { addDays, daysBetween, type IsoDay } from "@/lib/domain/day";
import { dayWeather, type Forecast, type HourWeather } from "@/lib/domain/weather";

/** Litres of a bag for clothes. Wash bag, shoes for sport and presents need their own room. */
export const BAGS = { backpack: 10, cabin: 20, suitcase: 40 } as const;
export type BagId = keyof typeof BAGS;
export const BAG_IDS = Object.keys(BAGS) as BagId[];
/** Longer journeys take too many clothes to plan them at once. */
export const MAX_TRIP_DAYS = 14;
/** So many days a forecast covers, today included. */
export const FORECAST_REACH = 16;
/** The weather of the same days a year ago has to be over, and the archive needs some days to know it. */
export const MAX_DAYS_AHEAD = 330;
const YEAR = 365;

/** The weather at the destination, for the days of the journey. From `lastYearFrom` on it is what these days brought a year ago. */
export type TripWeather = Forecast & { lastYearFrom: IsoDay | null; fetchedAt: string };
export type Stay = { firstDay: string; lastDay: string };
/** ahead: everything may change. now: only what lies in the bag is there. past: nothing changes any more. */
export type TripPhase = "ahead" | "now" | "past";

export const phaseOf = ({ firstDay, lastDay }: Stay, today: string): TripPhase => (today < firstDay ? "ahead" : today <= lastDay ? "now" : "past");
export const daysOf = ({ firstDay, lastDay }: Stay): IsoDay[] => Array.from({ length: daysBetween(firstDay, lastDay) + 1 }, (_, i) => addDays(firstDay, i));

/** Whether every day of the journey has a real forecast, also those that are over by now. */
export const hasForecast = (weather: TripWeather | null, stay: Stay): boolean => !!weather && !weather.lastYearFrom && daysOf(stay).every(covers(weather));

const covers = (forecast: Forecast | null) => (day: string) => !!forecast && dayWeather(forecast, day) !== null;
/** The days after the last one a forecast reaches. A day before its first one is over at the destination, whatever the clock at home says. */
export function daysBeyond(forecast: Forecast | null, stay: Stay, today: string): IsoDay[] {
  const reached = daysOf(stay).filter(covers(forecast)).at(-1) ?? "";
  return daysOf(stay).filter((day) => day >= today && day > reached);
}

export const aYearBefore = (day: string): IsoDay => addDays(day, -YEAR);
const aYearLater = (hour: HourWeather): HourWeather => ({ ...hour, time: addDays(hour.time.slice(0, 10), YEAR) + hour.time.slice(10) });

/**
 * Puts the weather of a journey together. A day that is over keeps what was known about it, because a forecast starts today.
 * `archive` are the hours of last year, with the dates of last year.
 */
export function tripWeather(stay: Stay, today: string, { before, forecast, archive, fetchedAt = new Date().toISOString() }: { before: TripWeather | null; forecast: Forecast | null; archive: Forecast | null; fetchedAt?: string }): TripWeather | null {
  const days = daysOf(stay);
  const covered = new Set<string>(days.filter(covers(forecast)));
  const beyond = new Set<string>(daysBeyond(forecast, stay, today));
  const over = new Set<string>(days.filter((day) => !covered.has(day) && !beyond.has(day)));
  const on = (which: ReadonlySet<string>, hours: HourWeather[] = []) => hours.filter((hour) => which.has(hour.time.slice(0, 10)));
  const lastYear = on(beyond, archive?.hours.map(aYearLater));
  const hours = [...on(over, before?.hours), ...on(covered, forecast?.hours), ...lastYear];
  const timezone = (forecast ?? archive ?? before)?.timezone;
  return hours.length > 0 && timezone ? { timezone, hours, fetchedAt, lastYearFrom: lastYear.length > 0 ? ([...beyond][0] as IsoDay) : null } : null;
}

const [STALE_MS, RETRY_MS] = [60 * 60_000, 10 * 60_000];
/** Whether the weather is worth a new question: once an hour while a forecast can say something, and soon after a failure. */
export function needsWeather(stay: Stay, { weather, weatherAt }: { weather: TripWeather | null; weatherAt: Date | null }, today: string, now = Date.now()): boolean {
  if (phaseOf(stay, today) === "past") return false;
  const age = weatherAt ? now - weatherAt.getTime() : Infinity;
  const ahead = daysOf(stay).filter((day) => day >= today);
  if (!ahead.every(covers(weather))) return age > RETRY_MS;
  return age > STALE_MS && daysBetween(today, ahead[0]) < FORECAST_REACH;
}
