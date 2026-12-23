import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Locale } from "@/i18n/config";
import { forecasts } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import type { Forecast } from "@/lib/domain/weather";
import { env } from "@/lib/env";

const numbers = z.array(z.number().nullable());
const response = z.object({
  timezone: z.string(),
  hourly: z.object({
    time: z.array(z.string()),
    temperature_2m: numbers, apparent_temperature: numbers, precipitation: numbers, precipitation_probability: numbers,
    wind_speed_10m: numbers,
  }),
});

async function getJson(url: URL, timeoutMs: number): Promise<unknown> {
  const answer = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "error", cache: "no-store" });
  if (!answer.ok) throw new Error(`weather service answered ${answer.status}`);
  return answer.json();
}

export async function fetchForecast(latitude: number, longitude: number, timeoutMs = 2_500): Promise<Forecast> {
  const url = new URL("/v1/forecast", env().weatherUrl);
  // Two decimals are about a kilometre: enough for weather, and the exact home stays here.
  url.search = new URLSearchParams({
    latitude: latitude.toFixed(2), longitude: longitude.toFixed(2), timezone: "auto", forecast_days: "3",
    hourly: "temperature_2m,apparent_temperature,precipitation,precipitation_probability,wind_speed_10m",
  }).toString();
  const { timezone, hourly: h } = response.parse(await getJson(url, timeoutMs));
  const hours = h.time.flatMap((time, i) => {
    const [temperature, apparent] = [h.temperature_2m[i], h.apparent_temperature[i]];
    if (temperature === null || temperature === undefined) return [];
    return [{
      time, temperature, apparent: apparent ?? temperature, precipitation: h.precipitation[i] ?? 0,
      precipitationProbability: h.precipitation_probability[i] ?? 0, wind: h.wind_speed_10m[i] ?? 0,
    }];
  });
  return { timezone, hours };
}

export type StoredForecast = { data: Forecast; fetchedAt: Date };
export async function storedForecast(tx: Tx, userId: string, at: { latitude: number; longitude: number }): Promise<StoredForecast | null> {
  const [row] = await tx.select().from(forecasts).where(eq(forecasts.userId, userId));
  // A forecast for the previous home town is worse than none.
  return row && row.latitude === at.latitude && row.longitude === at.longitude ? { data: row.data, fetchedAt: row.fetchedAt } : null;
}

export async function refreshForecast(userId: string, at: { latitude: number; longitude: number }): Promise<StoredForecast | null> {
  try {
    const data = await fetchForecast(at.latitude, at.longitude);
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

const places = z.object({
  results: z.array(z.object({
    name: z.string(), latitude: z.number(), longitude: z.number(), timezone: z.string().optional(),
    admin1: z.string().optional(), country: z.string().optional(),
  })).optional(),
});
export type Place = { name: string; label: string; latitude: number; longitude: number; timezone: string };

export async function searchPlaces(query: string, language: Locale): Promise<Place[]> {
  const url = new URL("/v1/search", env().geocodingUrl);
  url.search = new URLSearchParams({ name: query, count: "6", language, format: "json" }).toString();
  const { results = [] } = places.parse(await getJson(url, 4_000));
  return results.map((r) => ({
    name: r.name, label: [r.name, r.admin1, r.country].filter(Boolean).join(", "), latitude: r.latitude, longitude: r.longitude,
    timezone: r.timezone ?? "Europe/Berlin",
  }));
}
