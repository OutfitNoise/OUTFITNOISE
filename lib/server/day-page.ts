import "server-only";
import { after } from "next/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { loadDayContext, type DayChoice } from "@/lib/server/day-context";
import { buildDayView, type DayView } from "@/lib/server/day-view";
import { refreshForecast } from "@/lib/server/weather";

const STALE_MS = 60 * 60_000;
const PATIENCE_MS = 2_500;

/** Whoever has a text model and switched it on gets their looks from the AI. Everybody else gets them from the rules of the app. */
export const isByAi = async (tx: Tx, userId: string) => { const ai = await readAiSettings(tx, userId); return !!ai?.rerankEnabled && !!ai.textModel; };

/** `withoutAi` is the way out when the provider does not answer: the person asks for the looks of the app this once. */
export async function dayView(tx: Tx, userId: string, day: DayChoice, options: { waiveOuter?: boolean; withoutAi?: boolean } = {}): Promise<DayView> {
  return buildDayView(tx, await loadDayContext(tx, userId, day), { waiveOuter: options.waiveOuter, byAi: !options.withoutAi && await isByAi(tx, userId) });
}

/** The day as it is now. Weather is refreshed behind the scenes, so the look on screen never changes by itself. */
export async function loadDayPage(userId: string, day: DayChoice): Promise<DayView> {
  const load = () => runAsUser(userId, async (tx) => {
    const context = await loadDayContext(tx, userId, day);
    const { latitude, longitude } = context.profile;
    return { source: context.weatherSource, at: latitude === null || longitude === null ? null : { latitude, longitude }, view: await buildDayView(tx, context, { byAi: await isByAi(tx, userId) }) };
  });
  const { source, at, view } = await load();
  if (!at || source.kind === "manual") return view;
  const refresh = () => refreshForecast(userId, at).catch(() => null);
  if (source.kind === "none") {
    // Without any forecast it is worth a short wait. Afterwards the look stands on its own.
    const fresh = await Promise.race([refresh(), new Promise<null>((done) => setTimeout(done, PATIENCE_MS, null))]);
    return fresh ? (await load()).view : view;
  }
  if (Date.now() - Date.parse(source.fetchedAt) > STALE_MS) after(refresh);
  return view;
}
