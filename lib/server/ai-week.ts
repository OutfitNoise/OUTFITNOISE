import "server-only";
import { z } from "zod";
import { listOf } from "@/i18n/format";
import { AiError } from "@/lib/ai/errors";
import { suggestWeek } from "@/lib/ai/tasks";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { seasonOf } from "@/lib/domain/day";
import { clashInBag, litresOf, WASHED_AFTER } from "@/lib/domain/pack";
import { bestLook } from "@/lib/domain/search";
import { BAGS, phaseOf } from "@/lib/domain/trip";
import type { Look } from "@/lib/domain/types";
import { clashOf, type PlanDay } from "@/lib/domain/week";
import { neverTogether, occasionInWords, optionsOf, questionOf, sheetsAllowed, weatherInWords } from "@/lib/server/ai-looks";
import { lockPlans } from "@/lib/server/day-commands";
import { DayOutside, type DayContext } from "@/lib/server/day-context";
import { lookViolations, pieceView, type PieceView } from "@/lib/server/day-view";
import { shared, type Step } from "@/lib/server/live";
import { pieceSheets } from "@/lib/server/piece-sheets";
import { ratingContext } from "@/lib/server/rating-context";
import { beforePacking, findTrip, packBag, takenAnyway, type Given } from "@/lib/server/trips";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { fill, isUndecided, loadWeek, nameIn, viewOf, writeDay, type Planned, type Week, type WeekAnswer } from "@/lib/server/week";

/** `trip`: the days of this journey instead of the next seven. */
export const weekRequestSchema = z.object({ week: z.literal(true), trip: z.uuid().optional() });
/** A day that has its look, while the others are still on their way. */
export type WeekPart = { day: string; pieces: PieceView[]; title: string };

const idsOf = (look: Look) => look.map((w) => w.itemId);

/** The bag still has to be packed. `taken`: what comes along in any case. */
type Bag = { litres: number; taken: string[] };
type Loaded = Week & { bag: Bag | null };
/** The days as they are now. Null: the journey is gone. Before a journey the looks may come from the whole closet, on it only from the bag. */
async function load(tx: Tx, userId: string, tripId: string | undefined): Promise<Loaded | null> {
  const trip = tripId ? await findTrip(tx, tripId) : null;
  if (tripId && !trip) return null;
  const loaded = await loadWeek(tx, userId, trip);
  if (!trip || phaseOf(trip, loaded.today) !== "ahead") return { ...loaded, bag: null };
  return { ...loaded, bag: { litres: BAGS[trip.bag], taken: takenAnyway(loaded.entries) }, week: loaded.week.map((d) => ({ ...d, context: { ...d.context, search: beforePacking(d.context) } })) };
}

/** The days as the rules of a plan see them. `asked`: those that get a new look. */
const planDays = ({ week, trip }: Loaded, asked: Planned[]): PlanDay[] => week.flatMap((d): PlanDay[] => {
  const common = { day: d.context.day, search: d.context.search, washedAfter: trip?.washes ? WASHED_AFTER : undefined };
  return asked.includes(d) ? [{ ...common, kept: null, before: d.look }] : !isUndecided(d) && d.look ? [{ ...common, kept: d.look }] : [];
});
/** What speaks against a look next to those that are certain. */
function clashIn(days: PlanDay[], bag: Bag | null, looks: ReadonlyMap<string, Look>, name: string, look: Look) {
  const day = days.find((d) => d.day === name)!;
  return bag ? clashInBag(days, looks, day, look, bag) : clashOf(days, looks, day, look);
}

/** What the model gets to know: the person and the closet once, and what is different on each day. A day goes by its number, the first is 1. */
async function prepare(tx: Tx, userId: string, { week, trip, bag }: Loaded, asked: Planned[]) {
  const pinnedOf = ({ plan, byId }: DayContext) => (plan.pinnedId && byId.has(plan.pinnedId) ? [plan.pinnedId] : []);
  const [{ context: first }] = asked;
  // Pinned pieces come first, so that their pictures always go along.
  const pieces = new Map<string, WardrobeItem>(asked.flatMap((d) => pinnedOf(d.context)).map((id) => [id, first.byId.get(id)!]));
  for (const { context } of asked) for (const g of optionsOf(context)) pieces.set(g.id, g);
  const numberOf = (d: Planned) => week.indexOf(d) + 1;
  return {
    pieces: [...pieces.values()], sheetsAllowed: await sheetsAllowed(tx, userId),
    brief: {
      ...(await ratingContext(tx, first, "", [...pieces.values()])),
      season: seasonOf(first.day, first.latitude), commute: first.needs.commute, neverTogether: neverTogether(first),
      days: asked.map((d) => ({
        day: numberOf(d), occasion: occasionInWords(d.context), weather: weatherInWords(d.context), pinned: pinnedOf(d.context),
        notOnThisDay: [...d.context.search.restrictions.excludedToday].filter((id) => pieces.has(id)), before: d.look ? idsOf(d.look) : [],
      })),
      fixed: week.flatMap((d) => (!isUndecided(d) && d.look ? [{ day: numberOf(d), itemIds: idsOf(d.look) }] : [])),
      washedAfter: trip?.washes ? WASHED_AFTER : undefined,
      bag: bag ? { litres: bag.litres, packed: bag.taken, sizes: new Map([...pieces.values()].map((g) => [g.id, Math.round(litresOf(g) * 10) / 10])) } : undefined,
    },
  };
}

/**
 * Plans every day the person has not decided, in one question to the provider: the next seven, or those of a journey. Its looks have
 * to follow the rules of the day, of the plan and of the bag. Days it finds nothing good for get a look of the app. What changed
 * while it was thinking stays as the person left it.
 */
export async function* composeWeek(userId: string, tripId?: string): AsyncGenerator<Step<WeekPart, WeekAnswer>> {
  const started = performance.now();
  const before = await runAsUser(userId, async (tx) => {
    const loaded = await load(tx, userId, tripId);
    if (!loaded) throw new DayOutside();
    // Nothing leaves the server before the person switched this on.
    if (!loaded.byAi) throw new AiError("not_configured");
    const { week } = loaded;
    // A day without any possible look costs nothing: the model could not find one either.
    const asked = week.filter((d) => isUndecided(d) && bestLook(d.context.search));
    if (asked.length === 0) {
      const { t } = week[0].context;
      return { done: { ok: false, view: viewOf(loaded), text: t(week.some(isUndecided) ? "week.ai.impossible" : "week.done.nothing") } satisfies WeekAnswer };
    }
    return { loaded, asked, prepared: await prepare(tx, userId, loaded, asked) };
  });
  if ("done" in before) return yield { done: before.done! };
  const { loaded, asked, prepared: { pieces, brief, sheetsAllowed: most } } = before;
  const { week, bag } = loaded;
  const days = planDays(loaded, asked);

  yield* shared<WeekPart, WeekAnswer>(["week", userId, tripId, JSON.stringify(bag), ...asked.map((d) => questionOf(d.context) + JSON.stringify(d.look))].join("|"), async (tell) => {
    const { sheets, numbers } = await pieceSheets(userId, pieces, most);
    let firstLookMs: number | undefined;
    const looks = await suggestWeek(userId, {
      sheets, brief: { ...brief, options: brief.options.map((g) => ({ ...g, picture: numbers.get(g.id) })) },
      check(number, look, certain) {
        const { context } = week[number - 1];
        const violations = lookViolations(context, look);
        if (violations.length) return violations;
        const clash = clashIn(days, bag, new Map([...certain].map(([n, l]) => [week[n - 1].context.day, l])), context.day, look);
        return clash ? { before: "already_shown", look: "same_outfit_on_two_days", top: "top_or_dress_on_two_days", bag: "bag_too_full" }[clash] : [];
      },
      onLook({ day: number, look, title }) {
        firstLookMs ??= Math.round(performance.now() - started);
        const { context } = week[number - 1];
        tell({ day: context.day, title, pieces: look.map((w) => pieceView(context.t, context.byId.get(w.itemId)!, w.slot)) });
      },
    });
    console.info("week ready", { ms: Math.round(performance.now() - started), firstLookMs, sheets: sheets.length, pieces: pieces.length, days: asked.length, looks: looks.length });
    return runAsUser(userId, async (tx) => {
      await lockPlans(tx, userId);
      const now = await load(tx, userId, tripId);
      const { t } = week[0].context;
      if (!now) return { ok: false, view: viewOf(loaded), text: t("week.error.gone") };
      const unchanged = now.week.filter((d) => isUndecided(d) && asked.some((a) => a.context.day === d.context.day && questionOf(a.context) === questionOf(d.context)));
      const plan = planDays(now, unchanged);
      const byAi: Given = new Map();
      for (const { day: number, look, title, reason } of looks) {
        const { context } = unchanged.find((d) => d.context.day === week[number - 1].context.day) ?? {};
        // A lot can happen while the provider thinks: a new occasion, a look the person chose, a piece in the laundry, a smaller bag.
        if (!context || lookViolations(context, look).length) continue;
        if (now.bag && clashIn(plan, now.bag, new Map([...byAi].map(([day, given]) => [day, given.look])), context.day, look) === "bag") continue;
        byAi.set(context.day, { look, title, reason });
      }
      let rest: { planned: string[]; empty: string[] };
      if (now.bag) {
        const packed = await packBag(tx, userId, now.trip!, { again: true, given: byAi });
        rest = { ...packed, planned: packed.planned.filter((day) => !byAi.has(day)) };
      } else {
        for (const [day, { look, title, reason }] of byAi) {
          await writeDay(tx, userId, unchanged.find((d) => d.context.day === day)!.context, { currentLook: null, plannedLook: idsOf(look), aiLooks: [{ itemIds: idsOf(look), title, reason }] });
        }
        const open = unchanged.map((d) => d.context.day).filter((day) => !byAi.has(day));
        rest = await fill(tx, userId, (await loadWeek(tx, userId, now.trip)).week, (d) => open.includes(d.context.day), true);
      }
      const text = [
        byAi.size > 0 && t("week.ai.done", { count: byAi.size }), rest.planned.length > 0 && t("week.ai.filled", { count: rest.planned.length }),
        rest.empty.length > 0 && t("week.done.empty", { days: listOf(t, rest.empty.map(nameIn(now.week[0], now.trip))) }),
      ].filter(Boolean).join(" ");
      return { ok: true, view: viewOf(await loadWeek(tx, userId, now.trip && await findTrip(tx, now.trip.id))), text: text || t("week.done.nothing") };
    });
  });
}
