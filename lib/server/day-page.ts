import "server-only";
import { after } from "next/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { daysBetween } from "@/lib/domain/day";
import { FORECAST_REACH, needsWeather } from "@/lib/domain/trip";
import { loadDayContext, type DayChoice, type DayContext } from "@/lib/server/day-context";
import { buildDayView, type DayView } from "@/lib/server/day-view";
import { localDay } from "@/lib/server/profile";
import { refreshForecast, refreshTripWeather } from "@/lib/server/weather";

const STALE_MS = 60 * 60_000;
const PATIENCE_MS = 2_500;

/** Whoever has a text model and switched it on gets their looks from the AI. Everybody else gets them from the rules of the app. */
export const isByAi = async (tx: Tx, userId: string) => { const ai = await readAiSettings(tx, userId); return !!ai?.rerankEnabled && !!ai.textModel; };

/** `withoutAi` is the way out when the provider does not answer: the person asks for the looks of the app this once. */
export async function dayView(tx: Tx, userId: string, day: DayChoice, options: { withoutAi?: boolean } = {}): Promise<DayView> {
  return buildDayView(tx, await loadDayContext(tx, userId, day), { byAi: !options.withoutAi && await isByAi(tx, userId) });
}

/** Weather worth a question to the service. `urgent`: there is none yet. */
export type WeatherNeed = { urgent: boolean; refresh: () => Promise<unknown> };

/** For the days at home and for each journey. Nothing to fetch without a place, or when the person entered it all. */
export function weatherNeeds(userId: string, contexts: DayContext[]): WeatherNeed[] {
  const needs: WeatherNeed[] = [];
  const { latitude, longitude, timezone } = contexts[0].profile;
  const today = localDay(timezone);
  // One day less than the forecast has, so that one from yesterday still covers all of them. For an event behind that, no question helps.
  const atHome = contexts.filter((c) => !c.trip && daysBetween(today, c.day) < FORECAST_REACH - 1).map((c) => c.weatherSource).filter((s) => s.kind !== "manual");
  if (latitude !== null && longitude !== null && atHome.length > 0) {
    const urgent = atHome.some((s) => s.kind !== "forecast");
    const isOld = atHome.some((s) => s.kind === "forecast" && Date.now() - Date.parse(s.fetchedAt) > STALE_MS);
    if (urgent || isOld) needs.push({ urgent, refresh: () => refreshForecast(userId, { latitude, longitude }) });
  }
  for (const trip of new Map(contexts.flatMap((c) => (c.trip ? [[c.trip.id, c.trip] as const] : []))).values()) {
    if (needsWeather(trip, trip, today)) needs.push({ urgent: !trip.weather, refresh: () => refreshTripWeather(userId, trip, today) });
  }
  return needs;
}

/** A page with weather. It is refreshed behind the scenes, so that a look on screen never changes by itself. */
export async function withWeather<View>(load: () => Promise<{ view: View; needs: WeatherNeed[] }>): Promise<View> {
  const { needs, view } = await load();
  const refresh = (list: WeatherNeed[]) => Promise.all(list.map((need) => need.refresh().catch(() => null)));
  const old = needs.filter((need) => !need.urgent);
  if (old.length > 0) after(() => refresh(old));
  if (old.length === needs.length) return view;
  // Without a forecast it is worth a short wait. Afterwards the look stands on its own.
  const answers = await Promise.race([refresh(needs.filter((need) => need.urgent)), new Promise<null[]>((done) => setTimeout(done, PATIENCE_MS, []))]);
  return answers.some(Boolean) ? (await load()).view : view;
}

/** The day as it is now. */
export const loadDayPage = (userId: string, day: DayChoice): Promise<DayView> => withWeather(() => runAsUser(userId, async (tx) => {
  const context = await loadDayContext(tx, userId, day);
  return { needs: weatherNeeds(userId, [context]), view: await buildDayView(tx, context, { byAi: await isByAi(tx, userId) }) };
}));
