import "server-only";
import type { Locale } from "@/i18n/config";
import { isGermanPostcode, readPlaces, type Place } from "@/lib/domain/places";
import { env } from "@/lib/env";

const KEPT = 300;
const KEEP_MS = 60 * 60 * 1000;
/** Answers of the last hour. The service is free and asks for few requests, and people type the same places. */
const answers = new Map<string, { at: number; places: Place[] }>();

/** Only the typed text leaves this server. The point in the middle of Germany is the same for everybody. */
async function ask(query: string, language: Locale, more: Record<string, string>, signal: AbortSignal): Promise<{ features: unknown[] }> {
  const url = new URL("/api/", env().geocodingUrl);
  url.search = new URLSearchParams({ q: query, limit: "20", lang: language, lat: "51", lon: "10", zoom: "5", location_bias_scale: "0.6", ...more }).toString();
  const answer = await fetch(url, { signal, redirect: "error", cache: "no-store", headers: { "user-agent": "OUTFITNOISE place search" } });
  if (!answer.ok) throw new Error(`place search answered ${answer.status}`);
  return answer.json() as Promise<{ features: unknown[] }>;
}

export async function searchPlaces(query: string, language: Locale): Promise<Place[]> {
  const key = `${env().geocodingUrl} ${language} ${query.toLowerCase()}`;
  const known = answers.get(key);
  if (known && Date.now() - known.at < KEEP_MS) return known.places;
  const signal = AbortSignal.timeout(5_000);
  const parts = await Promise.all([
    ...(isGermanPostcode(query) ? [ask(query, language, { countrycode: "DE" }, signal)] : []),
    ask(query, language, {}, signal),
  ]);
  const places = readPlaces({ features: parts.flatMap((part) => part.features) }, query);
  answers.delete(key);
  answers.set(key, { at: Date.now(), places });
  if (answers.size > KEPT) answers.delete(answers.keys().next().value!);
  return places;
}
