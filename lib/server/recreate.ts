import "server-only";
import { recreateLook, type RecreatedLook } from "@/lib/ai/tasks";
import { runAsUser } from "@/lib/db/user-transaction";
import { itemFacts } from "@/lib/domain/recognize";
import { closenessOf, type Closeness, type Line } from "@/lib/domain/recreate";
import { blockOf, checkLook, templateOf } from "@/lib/domain/rules";
import { slotOf, type Look } from "@/lib/domain/types";
import { neverTogether, optionsOf, sheetsAllowed } from "@/lib/server/ai-looks";
import { loadDayContext, type DayContext } from "@/lib/server/day-context";
import { isByAi } from "@/lib/server/day-page";
import { blockText, pieceView, type PieceView } from "@/lib/server/day-view";
import { live, type Step } from "@/lib/server/live";
import { pieceSheets } from "@/lib/server/piece-sheets";
import { ratingContext } from "@/lib/server/rating-context";

export type RecreatedLine = Omit<Line, "itemId" | "category"> & { piece: PieceView | null; /** Why the piece cannot be worn today, in words. */ away: string | null };
export type RecreatedView = { title: string; reason: string; closeness: Closeness; /** Nothing that an outfit needs is missing. */ whole: boolean; lines: RecreatedLine[] };
export type Recreation = { /** Garments found in the picture. */ seen: number; looks: RecreatedView[] };

/** The question is what the person owns, not what is free today. What they never want to wear stays out. */
function anyDay(context: DayContext): DayContext {
  const wardrobe = context.wardrobe.map((g) => ({ ...g, availability: "available" as const }));
  return {
    ...context, wardrobe, byId: new Map(wardrobe.map((g) => [g.id, g])),
    search: { ...context.search, garments: wardrobe, restrictions: { ...context.search.restrictions, excludedToday: new Set(), packed: undefined } },
  };
}

function viewOf({ t, byId, search }: DayContext, { look, title, reason, lines }: RecreatedLook): RecreatedView {
  const slots = new Set(look.map((w) => w.slot));
  return {
    title, reason, closeness: closenessOf(lines), whole: templateOf(slots).every((slot) => slots.has(slot)),
    lines: lines.map(({ name, verdict, itemId, note }) => {
      const own = itemId ? byId.get(itemId)! : null;
      const block = own && blockOf(own, search.restrictions);
      return { name, verdict, note, piece: own && pieceView(t, own), away: block && `${blockText(t, own, block)}.` };
    }),
  };
}

/** Rebuilds the look of a picture from own pieces. Neither the picture nor the answer is stored. */
export async function* recreate(userId: string, photo: Buffer, signal?: AbortSignal): AsyncGenerator<Step<RecreatedView, Recreation>> {
  const started = performance.now();
  const { context, free, options, brief, sheets } = await runAsUser(userId, async (tx) => {
    const context = await loadDayContext(tx, userId, "today");
    const free = anyDay(context);
    const options = optionsOf(free);
    const { profile, remember, learned, options: pieces } = await ratingContext(tx, free, "", options);
    // The picture of the look takes the place of one sheet, so that a question never holds more pictures than one about a day.
    const sheets = await isByAi(tx, userId) ? Math.max(0, await sheetsAllowed(tx, userId) - 1) : 0;
    return { context, free, options, sheets, brief: { profile, remember, learned, options: pieces, neverTogether: neverTogether(free) } };
  });
  const pictures = await pieceSheets(userId, options, sheets);
  const owned = new Set(options.map(slotOf));
  const check = (look: Look, strict: boolean) => checkLook(look, { garments: free.byId, restrictions: free.search.restrictions, pairs: free.pairs })
    .filter((v) => v.kind !== "missing_slot" || (strict && owned.has(v.slot)));
  yield* live<RecreatedView, Recreation>(async (tell) => {
    const { garments, looks } = await recreateLook(userId, {
      photo, signal, check, sheets: pictures.sheets, facts: new Map(options.map((g) => [g.id, itemFacts(g)])),
      brief: { ...brief, options: brief.options.map((g) => ({ ...g, picture: pictures.numbers.get(g.id) })) },
      onLook: (look) => tell(viewOf(context, look)),
    });
    console.info("look recreated", { ms: Math.round(performance.now() - started), sheets: pictures.sheets.length, pieces: options.length, garments: garments.length, looks: looks.length });
    return { seen: garments.length, looks: looks.map((look) => viewOf(context, look)) };
  }).follow();
}
