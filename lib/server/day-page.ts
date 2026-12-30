import "server-only";
import { after } from "next/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { loadDayContext, type DayChoice, type DayContext } from "@/lib/server/day-context";
import { buildDayView, type DayView } from "@/lib/server/day-view";
import { refreshForecast } from "@/lib/server/weather";

const STALE_MS = 60 * 60_000;
const PATIENCE_MS = 2_500;

/** Whoever has a text model and switched it on gets their looks from the AI. Everybody else gets them from the rules of the app. */
export const isByAi = async (tx: Tx, userId: string) => { const ai = await readAiSettings(tx, userId); return !!ai?.rerankEnabled && !!ai.textModel; };

/** `withoutAi` is the way out when the provider does not answer: the person asks for the looks of the app this once. */
export async function dayView(tx: Tx, userId: string, day: DayChoice, options: { withoutAi?: boolean } = {}): Promise<DayView> {
  return buildDayView(tx, await loadDayContext(tx, userId, day), { byAi: !options.withoutAi && await isByAi(tx, userId) });
}

type At = { latitude: number; longitude: number };
/** Where the weather of these days comes from. Nothing to fetch without a place, or when the person entered it all. */
export function weatherNeed(contexts: DayContext[]): { at: At | null; fetchedAt: string | null } {
  const { latitude, longitude } = contexts[0].profile;
  const sources = contexts.map((c) => c.weatherSource).filter((s) => s.kind !== "manual");
  const at = latitude === null || longitude === null || sources.length === 0 ? null : { latitude, longitude };
  return { at, fetchedAt: sources.every((s) => s.kind === "forecast") ? sources[0]?.fetchedAt ?? null : null };
}

/** A page with weather. It is refreshed behind the scenes, so that a look on screen never changes by itself. */
export async function withWeather<View>(userId: string, load: () => Promise<{ view: View; at: At | null; fetchedAt: string | null }>): Promise<View> {
  const { at, fetchedAt, view } = await load();
  if (!at) return view;
  const refresh = () => refreshForecast(userId, at).catch(() => null);
  if (!fetchedAt) {
    // Without a forecast it is worth a short wait. Afterwards the look stands on its own.
    const fresh = await Promise.race([refresh(), new Promise<null>((done) => setTimeout(done, PATIENCE_MS, null))]);
    return fresh ? (await load()).view : view;
  }
  if (Date.now() - Date.parse(fetchedAt) > STALE_MS) after(refresh);
  return view;
}

/** The day as it is now. */
export const loadDayPage = (userId: string, day: DayChoice): Promise<DayView> => withWeather(userId, () => runAsUser(userId, async (tx) => {
  const context = await loadDayContext(tx, userId, day);
  return { ...weatherNeed([context]), view: await buildDayView(tx, context, { byAi: await isByAi(tx, userId) }) };
}));
