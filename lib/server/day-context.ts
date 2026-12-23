import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { formatterFor } from "@/i18n/format";
import { translatorFor } from "@/i18n/translator";
import type { T } from "@/i18n/types";
import { dailyExclusions, dayPlans, itemPairs, learnedPreferences } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { isOccasion, planDay, type DayNeeds, type OccasionId } from "@/lib/domain/day";
import { trusted } from "@/lib/domain/learned";
import { PairBook } from "@/lib/domain/rules";
import type { SearchInput } from "@/lib/domain/search";
import { likesAndDislikes } from "@/lib/domain/style-profile";
import { dayWeather, manualDayWeather, type DayWeather } from "@/lib/domain/weather";
import { getProfile, localDay, type Profile } from "@/lib/server/profile";
import { loadWardrobe, type WardrobeItem } from "@/lib/server/wardrobe";
import { storedForecast } from "@/lib/server/weather";

export type DayChoice = "today" | "tomorrow";
export type WeatherSource = { kind: "manual" } | { kind: "forecast"; fetchedAt: string; place: string | null } | { kind: "none" };

export type AiLook = { itemIds: string[]; title: string; reason: string };

export type DayContext = {
  /** In the language of the profile. */
  t: T;
  degrees: (celsius: number) => number;
  day: string;
  profile: Profile;
  wardrobe: WardrobeItem[];
  byId: Map<string, WardrobeItem>;
  plan: { occasion: OccasionId; eveningOccasion: OccasionId | null; note: string; pinnedId: string | null; currentLook: string[] | null; /** Null: the provider has not been asked for this day and occasion. */ aiLooks: AiLook[] | null; manual: boolean };
  needs: DayNeeds;
  weather: DayWeather | null;
  weatherSource: WeatherSource;
  pairs: PairBook;
  search: SearchInput;
};

/** Everything a decision about one day needs, read in one transaction. */
export async function loadDayContext(tx: Tx, userId: string, choice: DayChoice): Promise<DayContext> {
  const profile = await getProfile(tx, userId);
  const day = localDay(profile.timezone, choice === "tomorrow" ? 1 : 0);
  // One connection runs one query at a time, so there is nothing to gain from Promise.all here.
  const wardrobe = await loadWardrobe(tx);
  const [plan] = await tx.select().from(dayPlans).where(and(eq(dayPlans.userId, userId), eq(dayPlans.day, day)));
  const excluded = await tx.select({ id: dailyExclusions.itemId }).from(dailyExclusions)
    .where(and(eq(dailyExclusions.userId, userId), eq(dailyExclusions.day, day)));
  const pairFacts = await tx.select({ itemA: itemPairs.itemA, itemB: itemPairs.itemB, relation: itemPairs.relation }).from(itemPairs);
  const learnedRows = await tx.select().from(learnedPreferences).where(eq(learnedPreferences.muted, false));
  const history = await tx.execute<{ combo_key: string; days: number; verdict: -1 | 1 | null }>(sql`
    SELECT o.combo_key, (SELECT count(*)::int FROM app.wear_log l WHERE l.outfit_id = o.id) AS days, f.verdict
    FROM app.outfits o LEFT JOIN app.outfit_feedback f ON f.outfit_id = o.id`);
  const located = profile.latitude !== null && profile.longitude !== null;
  const forecast = located
    ? await storedForecast(tx, userId, { latitude: profile.latitude!, longitude: profile.longitude! })
    : null;

  const fromForecast = forecast ? dayWeather(forecast.data, day) : null;
  const weather = plan?.manualWeather ? manualDayWeather(plan.manualWeather) : fromForecast;
  const weatherSource: WeatherSource = plan?.manualWeather
    ? { kind: "manual" }
    : fromForecast
      ? { kind: "forecast", fetchedAt: forecast!.fetchedAt.toISOString(), place: profile.locationName }
      : { kind: "none" };

  const learned = new Map(learnedRows.map((r) => [r.key, trusted(r)]));
  const occasion = plan && isOccasion(plan.occasion) ? plan.occasion : isOccasion(profile.defaultOccasion) ? profile.defaultOccasion : "casual";
  const eveningOccasion = plan?.eveningOccasion && isOccasion(plan.eveningOccasion) ? plan.eveningOccasion : null;
  const needs = planDay({
    occasion, eveningOccasion, commute: profile.commute, weather, warmthOffset: (learned.get("warmth") ?? 0) * 2 + ({ cold: 0.8, warm: -0.8 }[String(profile.style.temperature)] ?? 0),
  });
  const pinnedId = plan?.pinnedItemId ?? null;
  return {
    t: translatorFor(resolveLocale({ saved: profile.locale })), degrees: formatterFor(profile).degrees, day, profile, wardrobe, byId: new Map(wardrobe.map((g) => [g.id, g])),
    plan: { occasion, eveningOccasion, note: plan?.note ?? "", pinnedId, currentLook: plan?.currentLook ?? null, aiLooks: plan?.aiLooks ?? null, manual: !!plan?.manualWeather },
    needs, weather, weatherSource, pairs: new PairBook(pairFacts),
    search: {
      garments: wardrobe,
      restrictions: { neverTerms: profile.neverTerms, excludedToday: new Set(excluded.map((e) => e.id)), pairs: pairFacts },
      needs,
      taste: { contrast: profile.contrast, favoriteColors: profile.favoriteColors, styleTags: profile.styleTags, learned, marks: likesAndDislikes(profile.style) },
      history: {
        today: day,
        wornCombos: new Map(history.rows.filter((r) => r.days > 0).map((r) => [r.combo_key, r.days])),
        verdicts: new Map(history.rows.flatMap((r) => (r.verdict ? [[r.combo_key, r.verdict] as const] : []))),
      },
      pinnedId,
    },
  };
}
