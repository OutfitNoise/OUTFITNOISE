import "server-only";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { forecasts, trips } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { daysBetween, WEEK_DAYS } from "@/lib/domain/day";
import { aYearBefore, daysBeyond, FORECAST_REACH, tripWeather, type Stay, type TripWeather } from "@/lib/domain/trip";
import type { Forecast } from "@/lib/domain/weather";
import { env } from "@/lib/env";

export type Coordinates = { latitude: number; longitude: number };

const numbers = z.array(z.number().nullable());
const response = z.object({
  timezone: z.string(),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: numbers, apparent_temperature: numbers, precipitation: numbers, wind_speed_10m: numbers,
    /** Only a forecast has it: what is over was wet or dry. */
    precipitation_probability: numbers.optional(),
  }),
});

async function getJson(url: URL, timeoutMs: number): Promise<unknown> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "error", cache: "no-store" });
  if (!answer.ok) throw new Error(`weather service answered ${answer.status}`);
  return answer.json();
}

const VALUES = "temperature_2m,apparent_temperature,precipitation,wind_speed_10m";
async function fetchHours(url: URL, at: Coordinates, question: Record<string, string>, timeoutMs: number): Promise<Forecast> {
  // Two decimals are about a kilometre: enough for weather, and the exact home stays here.
  url.search = new URLSearchParams({ latitude: at.latitude.toFixed(2), longitude: at.longitude.toFixed(2), timezone: "auto", ...question }).toString();
  const { timezone, hourly: h } = response.parse(await getJson(url, timeoutMs));
  const hours = h.time.flatMap((time, i) => {
    const [temperature, apparent] = [h.temperature_2m[i], h.apparent_temperature[i]];
    if (temperature === null || temperature === undefined) return [];
    return [{
      time, temperature, apparent: apparent ?? temperature, precipitation: h.precipitation[i] ?? 0,
      precipitationProbability: h.precipitation_probability?.[i] ?? 0, wind: h.wind_speed_10m[i] ?? 0,
    }];
  });
  return { timezone, hours };
}

/** One more than the week has, so that a forecast from yesterday still covers all of it. It is one request for the service either way. */
export const fetchForecast = (at: Coordinates, days = WEEK_DAYS + 1, timeoutMs = 2_500): Promise<Forecast> =>
  fetchHours(new URL("/v1/forecast", env().weatherUrl), at, { forecast_days: String(days), hourly: `${VALUES},precipitation_probability` }, timeoutMs);
const fetchArchive = (at: Coordinates, from: string, to: string): Promise<Forecast> =>
  fetchHours(new URL("/v1/archive", env().weatherArchiveUrl), at, { start_date: from, end_date: to, hourly: VALUES }, 4_000);

const orNull = (work: Promise<Forecast>) => work.catch((error: Error) => { console.warn("weather refresh failed", error.name); return null; });
/**
 * The weather at the destination, for the days of the journey: the forecast as far as it reaches, and for later days what the same
 * days brought a year ago. Without a forecast for a day in reach nothing is said about it. Never call it inside a transaction.
 */
export async function fetchTripWeather(trip: Stay & Coordinates, today: string, before: TripWeather | null): Promise<TripWeather | null> {
  const first = trip.firstDay > today ? trip.firstDay : today;
  const inReach = daysBetween(today, first) < FORECAST_REACH;
  const forecast = inReach ? await orNull(fetchForecast(trip, FORECAST_REACH)) : null;
  if (inReach && !forecast) return before;
  const later = daysBeyond(forecast, trip, today);
  const archive = later.length > 0 ? await orNull(fetchArchive(trip, aYearBefore(later[0]), aYearBefore(later[later.length - 1]))) : null;
  return tripWeather(trip, today, { before, forecast, archive });
}

export const timeZoneAt = (latitude: number, longitude: number): Promise<string | null> =>
  fetchForecast({ latitude, longitude }).then((forecast) => forecast.timezone, () => null);

export type StoredForecast = { data: Forecast; fetchedAt: Date };
export async function storedForecast(tx: Tx, userId: string, at: Coordinates): Promise<StoredForecast | null> {
  const [row] = await tx.select().from(forecasts).where(eq(forecasts.userId, userId));
  // A forecast for the previous home town is worse than none.
  return row && row.latitude === at.latitude && row.longitude === at.longitude ? { data: row.data, fetchedAt: row.fetchedAt } : null;
}

export async function refreshForecast(userId: string, at: Coordinates): Promise<StoredForecast | null> {
  try {
    const data = await fetchForecast(at);
    const values = { ...at, fetchedAt: new Date(), data };
    await runAsUser(userId, (tx) =>
      tx.insert(forecasts).values({ userId, ...values }).onConflictDoUpdate({ target: forecasts.userId, set: values }),
    );
    return { data, fetchedAt: values.fetchedAt };
  } catch (error) {
    console.warn("weather refresh failed", (error as Error).name);
    return null;
  }
}

/** Asks for the weather of a journey and keeps it, unless its days or its destination have changed in the meantime. */
export async function refreshTripWeather(userId: string, trip: typeof trips.$inferSelect, today: string): Promise<TripWeather | null> {
  const weather = await fetchTripWeather(trip, today, trip.weather);
  await runAsUser(userId, (tx) => tx.update(trips).set({ weather, weatherAt: new Date() }).where(and(
    eq(trips.id, trip.id), eq(trips.firstDay, trip.firstDay), eq(trips.lastDay, trip.lastDay), eq(trips.latitude, trip.latitude), eq(trips.longitude, trip.longitude),
  )));
  return weather;
}
