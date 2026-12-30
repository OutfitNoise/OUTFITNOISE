import "server-only";
import { z } from "zod";
import { listOf } from "@/i18n/format";
import { AiError } from "@/lib/ai/errors";
import { suggestWeek } from "@/lib/ai/tasks";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { seasonOf } from "@/lib/domain/day";
import { bestLook } from "@/lib/domain/search";
import type { Look } from "@/lib/domain/types";
import { clashOf, type PlanDay } from "@/lib/domain/week";
import { neverTogether, occasionInWords, optionsOf, questionOf, sheetsAllowed, weatherInWords } from "@/lib/server/ai-looks";
import { lockPlans } from "@/lib/server/day-commands";
import type { DayContext } from "@/lib/server/day-context";
import { lookViolations, pieceView, type PieceView } from "@/lib/server/day-view";
import { shared, type Step } from "@/lib/server/live";
import { pieceSheets } from "@/lib/server/piece-sheets";
import { ratingContext } from "@/lib/server/rating-context";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { fill, loadWeek, viewOf, weekdayIn, writeDay, type Planned, type WeekAnswer } from "@/lib/server/week";

export const weekRequestSchema = z.object({ week: z.literal(true) });
/** A day that has its look, while the others are still on their way. */
export type WeekPart = { day: string; pieces: PieceView[]; title: string };

const isUndecided = (d: Planned) => d.state === "open" || d.state === "planned";
const idsOf = (look: Look) => look.map((w) => w.itemId);

/** What the model gets to know: the person and the closet once, and what is different on each day. A day goes by its number, today is 1. */
async function prepare(tx: Tx, userId: string, week: Planned[], asked: Planned[]) {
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
      season: seasonOf(first.day, first.profile.latitude), commute: first.needs.commute, neverTogether: neverTogether(first),
      days: asked.map((d) => ({
        day: numberOf(d), occasion: occasionInWords(d.context), weather: weatherInWords(d.context), pinned: pinnedOf(d.context),
        notOnThisDay: [...d.context.search.restrictions.excludedToday].filter((id) => pieces.has(id)), before: d.look ? idsOf(d.look) : [],
      })),
      fixed: week.flatMap((d) => (!isUndecided(d) && d.look ? [{ day: numberOf(d), itemIds: idsOf(d.look) }] : [])),
    },
  };
}

/**
 * Plans every day the person has not decided, in one question to the provider. Its looks have to follow the rules of the day and
 * of the week. Days it finds nothing good for get a look of the app. What changed while it was thinking stays as the person left it.
 */
export async function* composeWeek(userId: string): AsyncGenerator<Step<WeekPart, WeekAnswer>> {
  const started = performance.now();
  const before = await runAsUser(userId, async (tx) => {
    const loaded = await loadWeek(tx, userId);
    // Nothing leaves the server before the person switched this on.
    if (!loaded.byAi) throw new AiError("not_configured");
    const { week } = loaded;
    // A day without any possible look costs nothing: the model could not find one either.
    const asked = week.filter((d) => isUndecided(d) && bestLook(d.context.search));
    if (asked.length === 0) {
      const { t } = week[0].context;
      return { done: { ok: false, view: viewOf(loaded), text: t(week.some(isUndecided) ? "week.ai.impossible" : "week.done.nothing") } satisfies WeekAnswer };
    }
    return { week, asked, prepared: await prepare(tx, userId, week, asked) };
  });
  if ("done" in before) return yield { done: before.done! };
  const { week, asked, prepared: { pieces, brief, sheetsAllowed: most } } = before;
  const days = week.flatMap((d): PlanDay[] => {
    const { day, search } = d.context;
    return asked.includes(d) ? [{ day, search, kept: null, before: d.look }] : !isUndecided(d) && d.look ? [{ day, search, kept: d.look }] : [];
  });

  yield* shared<WeekPart, WeekAnswer>(["week", userId, ...asked.map((d) => questionOf(d.context) + JSON.stringify(d.look))].join("|"), async (tell) => {
    const { sheets, numbers } = await pieceSheets(userId, pieces, most);
    let firstLookMs: number | undefined;
    const looks = await suggestWeek(userId, {
      sheets, brief: { ...brief, options: brief.options.map((g) => ({ ...g, picture: numbers.get(g.id) })) },
      check(number, look, certain) {
        const { context } = week[number - 1];
        const violations = lookViolations(context, look);
        if (violations.length) return violations;
        const clash = clashOf(days, new Map([...certain].map(([n, l]) => [week[n - 1].context.day, l])), days.find((d) => d.day === context.day)!, look);
        return clash ? { before: "already_shown", look: "same_outfit_on_two_days", top: "top_or_dress_on_two_days" }[clash] : [];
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
      const now = await loadWeek(tx, userId);
      const unchanged = now.week.filter((d) => isUndecided(d) && asked.some((a) => a.context.day === d.context.day && questionOf(a.context) === questionOf(d.context)));
      const byAi = new Set<string>();
      for (const { day: number, look, title, reason } of looks) {
        const { context } = unchanged.find((d) => d.context.day === week[number - 1].context.day) ?? {};
        // A lot can happen while the provider thinks: a new occasion, a look the person chose, a piece in the laundry.
        if (!context || lookViolations(context, look).length) continue;
        await writeDay(tx, userId, context, { currentLook: null, plannedLook: idsOf(look), aiLooks: [{ itemIds: idsOf(look), title, reason }] });
        byAi.add(context.day);
      }
      const rest = unchanged.map((d) => d.context.day).filter((day) => !byAi.has(day));
      const { planned, empty } = await fill(tx, userId, (await loadWeek(tx, userId)).week, (d) => rest.includes(d.context.day), true);
      const { t } = now.week[0].context;
      const text = [
        byAi.size > 0 && t("week.ai.done", { count: byAi.size }), planned.length > 0 && t("week.ai.filled", { count: planned.length }),
        empty.length > 0 && t("week.done.empty", { days: listOf(t, empty.map(weekdayIn(now.week[0].context))) }),
      ].filter(Boolean).join(" ");
      return { ok: true, view: viewOf(await loadWeek(tx, userId)), text: text || t("week.done.nothing") };
    });
  });
}
