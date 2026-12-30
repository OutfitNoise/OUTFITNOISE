import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { formatterFor } from "@/i18n/format";
import { translatorFor } from "@/i18n/translator";
import type { T } from "@/i18n/types";
import { dailyExclusions, dayPlans, itemPairs, learnedPreferences } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { addDays, isOccasion, planDay, WEEK_DAYS, weekdayOf, type DayNeeds, type IsoDay, type OccasionId } from "@/lib/domain/day";
import { trusted } from "@/lib/domain/learned";
import { PairBook } from "@/lib/domain/rules";
import { daysBetween } from "@/lib/domain/score";
import type { SearchInput } from "@/lib/domain/search";
import { likesAndDislikes } from "@/lib/domain/style-profile";
import { dayWeather, manualDayWeather, type DayWeather } from "@/lib/domain/weather";
import { getProfile, localDay, type Profile } from "@/lib/server/profile";
import { loadWardrobe, type WardrobeItem } from "@/lib/server/wardrobe";
import { storedForecast } from "@/lib/server/weather";

/** The words stay right when a page is open over midnight. Every other day of the week goes by its date. */
export type DayChoice = "today" | "tomorrow" | IsoDay;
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
  plan: {
    occasion: OccasionId; /** Null: nobody chose one for this day, it has the usual one. */ ownOccasion: OccasionId | null;
    eveningOccasion: OccasionId | null; note: string; pinnedId: string | null;
    /** The choice of the person. */ currentLook: string[] | null; /** The proposal of the app from planning the week. */ plannedLook: string[] | null;
    /** Null: the provider has not been asked for this day and occasion. */ aiLooks: AiLook[] | null; manual: boolean;
  };
  needs: DayNeeds;
  weather: DayWeather | null;
  weatherSource: WeatherSource;
  pairs: PairBook;
  search: SearchInput;
};

type PlanRow = typeof dayPlans.$inferSelect;
type Facts = Awaited<ReturnType<typeof loadFacts>>;

/** What is the same for every day. */
async function loadFacts(tx: Tx, userId: string, profile: Profile) {
  // One connection runs one query at a time, so there is nothing to gain from Promise.all here.
  const wardrobe = await loadWardrobe(tx);
  const pairFacts = await tx.select({ itemA: itemPairs.itemA, itemB: itemPairs.itemB, relation: itemPairs.relation }).from(itemPairs);
  const learnedRows = await tx.select().from(learnedPreferences).where(eq(learnedPreferences.muted, false));
  const history = await tx.execute<{ combo_key: string; days: number; verdict: -1 | 1 | null }>(sql`
    SELECT o.combo_key, (SELECT count(*)::int FROM app.wear_log l WHERE l.outfit_id = o.id) AS days, f.verdict
    FROM app.outfits o LEFT JOIN app.outfit_feedback f ON f.outfit_id = o.id`);
  const located = profile.latitude !== null && profile.longitude !== null;
  return {
    profile, wardrobe, byId: new Map(wardrobe.map((g) => [g.id, g])), pairFacts, pairs: new PairBook(pairFacts),
    learned: new Map(learnedRows.map((r) => [r.key, trusted(r)])),
    wornCombos: new Map(history.rows.filter((r) => r.days > 0).map((r) => [r.combo_key, r.days])),
    verdicts: new Map(history.rows.flatMap((r) => (r.verdict ? [[r.combo_key, r.verdict] as const] : []))),
    forecast: located ? await storedForecast(tx, userId, { latitude: profile.latitude!, longitude: profile.longitude! }) : null,
    t: translatorFor(resolveLocale({ saved: profile.locale })), degrees: formatterFor(profile).degrees,
  };
}

/** The occasion of a weekday without a word about it: from the usual week, and without one the default. */
export function usualOccasion(profile: Pick<Profile, "defaultOccasion" | "weekOccasions">, day: string): OccasionId {
  return [profile.weekOccasions[weekdayOf(day)] ?? "", profile.defaultOccasion].find(isOccasion) ?? "casual";
}

function contextOf(facts: Facts, day: string, plan: PlanRow | undefined, excludedToday: Set<string>): DayContext {
  const { profile, forecast, learned } = facts;
  const fromForecast = forecast ? dayWeather(forecast.data, day) : null;
  const weather = plan?.manualWeather ? manualDayWeather(plan.manualWeather) : fromForecast;
  const weatherSource: WeatherSource = plan?.manualWeather
    ? { kind: "manual" }
    : fromForecast
      ? { kind: "forecast", fetchedAt: forecast!.fetchedAt.toISOString(), place: profile.locationName }
      : { kind: "none" };

  const ownOccasion = plan?.occasion && isOccasion(plan.occasion) ? plan.occasion : null;
  const occasion = ownOccasion ?? usualOccasion(profile, day);
  const eveningOccasion = plan?.eveningOccasion && isOccasion(plan.eveningOccasion) ? plan.eveningOccasion : null;
  const needs = planDay({
    occasion, eveningOccasion, commute: profile.commute, weather, warmthOffset: (learned.get("warmth") ?? 0) * 2 + ({ cold: 0.8, warm: -0.8 }[String(profile.style.temperature)] ?? 0),
  });
  const pinnedId = plan?.pinnedItemId ?? null;
  return {
    t: facts.t, degrees: facts.degrees, day, profile, wardrobe: facts.wardrobe, byId: facts.byId,
    plan: {
      occasion, ownOccasion, eveningOccasion, note: plan?.note ?? "", pinnedId,
      currentLook: plan?.currentLook ?? null, plannedLook: plan?.plannedLook ?? null, aiLooks: plan?.aiLooks ?? null, manual: !!plan?.manualWeather,
    },
    needs, weather, weatherSource, pairs: facts.pairs,
    search: {
      garments: facts.wardrobe,
      restrictions: { neverTerms: profile.neverTerms, excludedToday, pairs: facts.pairFacts },
      needs,
      taste: { contrast: profile.contrast, favoriteColors: profile.favoriteColors, styleTags: profile.styleTags, learned, marks: likesAndDislikes(profile.style) },
      history: { today: day, wornCombos: facts.wornCombos, verdicts: facts.verdicts },
      pinnedId,
    },
  };
}

async function loadDays(tx: Tx, userId: string, profile: Profile, days: string[]): Promise<DayContext[]> {
  const facts = await loadFacts(tx, userId, profile);
  const rows = await tx.select().from(dayPlans).where(and(eq(dayPlans.userId, userId), inArray(dayPlans.day, days)));
  const excluded = await tx.select({ day: dailyExclusions.day, id: dailyExclusions.itemId }).from(dailyExclusions)
    .where(and(eq(dailyExclusions.userId, userId), inArray(dailyExclusions.day, days)));
  return days.map((day) => contextOf(facts, day, rows.find((r) => r.day === day), new Set(excluded.filter((e) => e.day === day).map((e) => e.id))));
}

export class DayOutside extends Error { override name = "DayOutside"; }
/** The calendar day behind a choice. A day outside of the week cannot be planned. */
export function dayOf(choice: DayChoice, timezone: string): string {
  const today = localDay(timezone);
  if (choice === "today" || choice === "tomorrow") return addDays(today, choice === "today" ? 0 : 1);
  const ahead = daysBetween(today, choice);
  if (ahead < 0 || ahead >= WEEK_DAYS) throw new DayOutside();
  return choice;
}

/** Everything a decision about one day needs, read in one transaction. */
export async function loadDayContext(tx: Tx, userId: string, choice: DayChoice): Promise<DayContext> {
  const profile = await getProfile(tx, userId);
  return (await loadDays(tx, userId, profile, [dayOf(choice, profile.timezone)]))[0];
}

/** The next seven days, today first. The wardrobe is only read once. */
export async function loadWeekContexts(tx: Tx, userId: string): Promise<DayContext[]> {
  const profile = await getProfile(tx, userId);
  const today = localDay(profile.timezone);
  return loadDays(tx, userId, profile, Array.from({ length: WEEK_DAYS }, (_, ahead) => addDays(today, ahead)));
}
