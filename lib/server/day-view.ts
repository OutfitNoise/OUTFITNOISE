import "server-only";
import { desc, eq } from "drizzle-orm";
import { formatterFor, listOf } from "@/i18n/format";
import type { T } from "@/i18n/types";
import { outfits, wearLog } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import type { OccasionId } from "@/lib/domain/day";
import { reservedFrom } from "@/lib/domain/events";
import { isShort, placeOf, type Place } from "@/lib/domain/flat-lay";
import { differenceNote, explainLook, garmentLabel, slotLabel, type LookNotes } from "@/lib/domain/explain";
import { blockOf, checkLook, lookDistance, MIN_DISTANCE, type Block, type Violation } from "@/lib/domain/rules";
import { repair, suggest, type Conflict, type Role } from "@/lib/domain/search";
import { misfitOf } from "@/lib/domain/week";
import { lookKey, slotOf, type Crop, type ItemCategory, type Look, type Slot } from "@/lib/domain/types";
import { weatherLine, type DayPart } from "@/lib/domain/weather";
import type { DayContext, WeatherSource } from "@/lib/server/day-context";
import type { WardrobeItem } from "@/lib/server/wardrobe";

/** What the browser needs to draw one garment. No private fields beyond that. */
export type PieceView = {
  id: string; slot: Slot; category: ItemCategory; label: string; brand: string | null; detail: string | null; mediaId: string | null; cutout: boolean;
  aspect: number | null; crop: Crop | null; colorHex: string | null; long: boolean; short: boolean;
  /** Where an accessory is worn. */
  place: Place | null;
};
export type OptionView = PieceView & { note: string | null };
export type SwapView =
  | { kind: "replace"; options: OptionView[]; removable: boolean }
  | { kind: "preview"; look: PieceView[]; changes: { slot: Slot; from: string; to: string | null }[] }
  | { kind: "none"; text: string };
export type LookView = {
  /** current: the person chose it. planned: the app did, for this week. idea: from the AI. */
  key: string; role: Role | "current" | "planned" | "idea"; pieces: PieceView[]; notes: LookNotes;
  /** What the AI calls its look and why it chose it. */
  title?: string; reason?: string;
  /** Pieces of a look for an event that are not there. */
  missing?: MissingPiece[];
  /** Ready-made answers for a tap on each piece, so that the tray opens without waiting. */
  swaps: Record<string, SwapView>;
};
/** `button`: how the person says that it is there again. Null: they ruled it out themselves. */
export type MissingPiece = { itemId: string; block: Block; text: string; button: string | null };
export type Fix =
  | { kind: "release"; itemId: string; label: string; button: string }
  | { kind: "unpin"; button: string }
  | { kind: "add"; button: string };
export type DayView = {
  day: string; weatherLine: string | null; weatherSource: WeatherSource;
  /** The journey the day belongs to. Its looks come from the packing list. */
  trip: { id: string; place: string } | null;
  hours: { part: DayPart; temperature: number; rain: boolean; windy: boolean }[];
  occasion: OccasionId; eveningOccasion: OccasionId | null; note: string; /** The name of the event on this day. */ event: string | null;
  pinned: PieceView | null;
  looks: LookView[];
  /** Why there are fewer than three looks, or what changed since the last visit. */
  limit: string | null; notice: string | null;
  conflict: { text: string; fix: Fix | null } | null;
  worn: { id: string; lookKey: string } | null;
  itemCount: number;
  /** The looks come from the AI provider of the person, not from the rules of the app. */
  byAi: boolean;
  /** There is no look of the AI for this day yet. The page asks for it, because that takes a while. */
  ask: boolean;
};

/** Names that take the plural, in every language, because people name garments as they like. */
const PLURAL = /schuhe|sneaker|boots|stiefel|sandalen|jeans$|\b(shoes|trainers|sandals|loafers|heels|jeans|trousers|pants|shorts|chinos|leggings|tights|socks|gloves|glasses|sunglasses)(,|$)/i;
export function blockText(t: T, g: WardrobeItem, block: Block): string {
  const name = garmentLabel(t, g);
  return t(`day.block.${block}`, { name, many: String(PLURAL.test(name)) });
}

export function pieceView(t: T, g: WardrobeItem, slot: Slot = slotOf(g)): PieceView {
  return {
    id: g.id, slot, category: g.category, label: garmentLabel(t, g), brand: g.brand, detail: g.detail, mediaId: g.mediaId, cutout: g.hasCutout,
    aspect: g.aspect, crop: g.crop, colorHex: g.colorHex, long: g.length === "long", short: isShort(g), place: g.category === "accessory" ? placeOf(g) : null,
  };
}

const RELEASES = { not_today: "allowToday", not_packed: "takeAlong", laundry: "back", lent: "back" } as const;
const releaseText = (t: T, block: Block): string | null => (block in RELEASES ? t(`day.conflict.${RELEASES[block as keyof typeof RELEASES]}`) : null);

/** What a look for an event still lacks. Any other day gets other pieces instead, but this look may wait until then. */
export function missingFrom(context: DayContext, look: Look): MissingPiece[] {
  const { t, byId, away, plan, search } = context;
  if (!plan.event) return [];
  return look.flatMap(({ itemId }) => {
    const g = byId.get(itemId)!;
    const block = blockOf(g, search.restrictions) ?? away.get(itemId);
    return block ? [{ itemId, block, text: `${blockText(t, g, block)}.`, button: releaseText(t, block) }] : [];
  });
}

/** Says that an event in the next days needs pieces of this look. The person decides, so nothing is ruled out. */
export function reservedText({ t, day, reserved, byId, profile }: DayContext, look: Look): string | null {
  const next = reservedFrom(reserved, day, look.map((w) => w.itemId));
  return next && t("day.reserved", { event: next.event, date: formatterFor(profile).shortMonthDay(next.day), names: listOf(t, next.itemIds.map((id) => garmentLabel(t, byId.get(id)!))) });
}

const MAX_OPTIONS = 8;
function swapView(context: DayContext, look: Look, itemId: string): SwapView {
  const { t } = context;
  const current = context.byId.get(itemId)!;
  const result = repair(context.search, look, itemId);
  if (result.kind === "preview") {
    return { kind: "preview", look: piecesOf(context, result.look), changes: result.changes };
  }
  if (result.kind === "none") {
    const text =
      result.reason === "pinned" ? t("day.pinnedPiece", { name: garmentLabel(t, current) })
      : !result.proven ? t("day.searchTooLong")
      : result.reason === "nothing_free" && context.search.restrictions.packed ? t("day.nothingPacked")
      : t(`day.${result.reason === "nothing_free" ? "nothingFree" : "nothingFits"}.${result.slot}`);
    return { kind: "none", text };
  }
  return {
    kind: "replace",
    removable: result.options.length === 0,
    options: result.options.slice(0, MAX_OPTIONS).map((id) => {
      const g = context.byId.get(id)!;
      return { ...pieceView(t, g), note: differenceNote(t, g, current, context.needs) };
    }),
  };
}

const DRAW_ORDER: Slot[] = ["bottom", "dress", "top", "mid", "outer", "shoes", "accessory"];
const piecesOf = (context: DayContext, look: Look): PieceView[] =>
  [...look].sort((a, b) => DRAW_ORDER.indexOf(a.slot) - DRAW_ORDER.indexOf(b.slot)).map((w) => pieceView(context.t, context.byId.get(w.itemId)!, w.slot));

export function lookView(context: DayContext, look: Look, role: LookView["role"], idea?: { title: string; reason: string }): LookView {
  const view = plainLookView(context, look, role);
  if (!idea) return view;
  return { ...view, ...idea, notes: { ...view.notes, reasons: [{ text: idea.reason, basis: context.t("look.basis.provider") }, ...view.notes.reasons] } };
}
function plainLookView(context: DayContext, look: Look, role: LookView["role"]): LookView {
  const notes = explainLook(context.t, {
    look, garments: context.byId, needs: context.needs, pairs: context.pairs,
    wornCombos: context.search.history.wornCombos, favoriteColors: context.search.taste.favoriteColors, degrees: context.degrees,
  });
  const missing = missingFrom(context, look);
  return {
    key: look.map((w) => w.itemId).sort().join("+"), role, pieces: piecesOf(context, look),
    notes: { ...notes, hint: [notes.hint, reservedText(context, look)].filter(Boolean).join(" ") || null },
    ...(missing.length > 0 && { missing }),
    swaps: Object.fromEntries(look.map((w) => [w.itemId, swapView(context, look, w.itemId)])),
  };
}

/** Ids from the browser become a look only through the own wardrobe. Unknown ids yield null. */
export function toLook(context: DayContext, ids: string[]): Look | null {
  const look: Look = [];
  for (const id of ids) {
    const g = context.byId.get(id);
    if (!g) return null;
    look.push({ slot: slotOf(g), itemId: id });
  }
  return look;
}

/** What speaks against suggesting this look: the same judge for the rules, the AI and every save. */
export const lookViolations = (context: DayContext, look: Look): Violation[] => checkLook(look, {
  garments: context.byId, restrictions: context.search.restrictions, pairs: context.pairs, pinnedId: context.plan.pinnedId,
});
/** The looks of the AI that can still be worn. A garment may have gone to the laundry since. */
export const aiLooksOf = (context: DayContext) => (context.plan.aiLooks ?? []).flatMap(({ itemIds, title, reason }) => {
  const look = toLook(context, itemIds);
  return look && lookViolations(context, look).length === 0 ? [{ look, title, reason }] : [];
});

/** The first thing that speaks against wearing this look now, as a sentence. */
export function objection(context: DayContext, look: Look): string | null {
  const [violation] = checkLook(look, { garments: context.byId, restrictions: context.search.restrictions, pairs: context.pairs });
  if (!violation) return null;
  const { t } = context;
  const name = (id: string) => garmentLabel(t, context.byId.get(id)!);
  switch (violation.kind) {
    case "blocked": return `${blockText(t, context.byId.get(violation.itemId)!, violation.block)}.`;
    case "forbidden_pair": return t("day.objection.pair", { first: name(violation.itemIds[0]), second: name(violation.itemIds[1]) });
    case "missing_slot": return t("day.objection.missing", { slot: slotLabel(t, violation.slot) });
    case "slot_taken": return t("day.objection.taken", { slot: slotLabel(t, violation.slot) });
    default: return t("day.objection.invalid");
  }
}

function conflictView(context: DayContext, conflict: Conflict): DayView["conflict"] {
  const { t, plan: { pinnedId } } = context;
  const pinned = pinnedId ? context.byId.get(pinnedId) : undefined;
  const pinnedBlock = pinned ? blockOf(pinned, context.search.restrictions) : null;
  const missing = listOf(t, conflict.slots.map((s) => slotLabel(t, s)));
  const text =
    conflict.reason === "pinned_blocked" && pinned && pinnedBlock ? `${blockText(t, pinned, pinnedBlock)}.`
    : conflict.reason === "missing_slot" ? t("day.conflict.missing", { slots: missing })
    : t("day.conflict.exclusive");
  const fix = conflict.relaxation;
  if (!fix) return { text, fix: conflict.reason === "missing_slot" ? { kind: "add", button: t("day.conflict.add") } : null };
  if (fix.kind === "unpin") return { text, fix: { kind: "unpin", button: t("day.conflict.unpin") } };
  const g = context.byId.get(fix.itemId)!;
  return {
    text: `${text} ${fix.itemId === pinnedId ? "" : `${blockText(t, g, fix.block)}.`}`.trim(),
    fix: { kind: "release", itemId: fix.itemId, label: garmentLabel(t, g), button: releaseText(t, fix.block)! },
  };
}

/** The look that is set for a day: what the person chose, otherwise what the app planned. Without a piece that is gone or was pinned since, it is none. */
export function setLook(context: DayContext): { look: Look; role: "current" | "planned" } | null {
  const { currentLook, plannedLook, pinnedId } = context.plan;
  for (const [role, ids] of [["current", currentLook], ["planned", plannedLook]] as const) {
    const look = ids && toLook(context, ids);
    if (look && (!pinnedId || ids.includes(pinnedId))) return { look, role };
  }
  return null;
}

/** What the person should know about a look that was chosen before the weather changed. */
export function weatherHint(context: DayContext, look: Look): string | null {
  const misfit = misfitOf(context.search, look);
  return misfit && context.t(`day.misfit.${misfit}`);
}

/**
 * The look that is set for the day, repaired when a garment has become unavailable in the meantime. With the AI in charge
 * the rules replace nothing: the look is given up with a notice, and the AI is asked. A look the person chose for an event
 * stays as it is, and the page says what is missing.
 */
function chosenLook(context: DayContext, byAi: boolean): { look: Look | null; role: "current" | "planned"; notice: string | null; hint?: string | null } | null {
  const { t } = context;
  const set = setLook(context);
  if (!set) return null;
  const { role } = set;
  if (context.plan.event && role === "current") {
    const isMissing = missingFrom(context, set.look).length > 0;
    return { ...set, notice: isMissing ? null : objection(context, set.look), hint: weatherHint(context, set.look) };
  }
  let look = set.look;
  const notices: string[] = [];
  for (const worn of [...look]) {
    const g = context.byId.get(worn.itemId)!;
    const block = blockOf(g, context.search.restrictions);
    if (!block || !look.some((w) => w.itemId === worn.itemId)) continue;
    if (byAi) return { look: null, role, notice: `${blockText(t, g, block)}.` };
    const result = repair(context.search, look, worn.itemId);
    if (result.kind === "none") return null;
    look = result.look;
    const replacements = result.changes.flatMap((c) => (c.to ? [garmentLabel(t, context.byId.get(c.to)!)] : []));
    notices.push(`${blockText(t, g, block)}. ${replacements.length ? t("day.notice.replaced", { names: listOf(t, replacements) }) : t("day.notice.unchanged")}`);
  }
  const { pinnedId } = context.plan;
  if (pinnedId && !look.some((w) => w.itemId === pinnedId)) return null;
  if (objection(context, look)) return null;
  return { look, role, notice: notices.join(" ") || null, hint: weatherHint(context, look) };
}

export async function buildDayView(tx: Tx, context: DayContext, options: { byAi?: boolean } = {}): Promise<DayView> {
  const { plan, t } = context;
  const result = suggest(context.search);
  const byAi = options.byAi ?? false;
  const kept = chosenLook(context, byAi);
  const chosen = kept?.look;
  const looks: { look: Look; role: LookView["role"]; idea?: { title: string; reason: string } }[] = byAi
    ? aiLooksOf(context).map(({ look, title, reason }) => ({ look, role: "idea", idea: { title, reason } }))
    : result.suggestions.map(({ look, role }) => ({ look, role }));
  if (chosen) {
    // The person's own choice stays in front; alternatives must still be real alternatives to it.
    const others = looks.filter((l) => lookDistance(l.look, chosen) >= MIN_DISTANCE).slice(0, 3);
    const same = looks.find((l) => lookKey(l.look) === lookKey(chosen));
    looks.splice(0, looks.length, { look: chosen, role: kept.role, idea: same?.idea }, ...others);
  }
  const limit =
    looks.length > 0 && looks.length < 3 && !chosen && !byAi
      ? !result.proven ? t("day.limit.time")
        : result.scarceSlots.length > 0
          ? t("day.limit.scarce", { looks: looks.length, slots: result.scarceSlots.length, names: result.scarceSlots.map((s) => slotLabel(t, s)).join(", ") })
          : t("day.limit.variety")
      : null;
  const [worn] = await tx.select({ id: wearLog.id, lookKey: outfits.comboKey }).from(wearLog)
    .innerJoin(outfits, eq(outfits.id, wearLog.outfitId)).where(eq(wearLog.wornOn, context.day)).orderBy(desc(wearLog.createdAt)).limit(1);
  const pinned = plan.pinnedId ? context.byId.get(plan.pinnedId) : undefined;
  return {
    day: context.day,
    weatherLine: context.weather ? weatherLine(t, context.weather, context.degrees) : null,
    weatherSource: context.weatherSource,
    trip: context.trip && { id: context.trip.id, place: context.trip.place },
    hours: (context.weather ?? []).map((p) => ({ part: p.part, temperature: p.temperature, rain: p.rain, windy: p.windy })),
    occasion: plan.occasion, eveningOccasion: plan.eveningOccasion, note: plan.note, event: plan.event,
    pinned: pinned ? pieceView(t, pinned) : null,
    looks: looks.map(({ look, role, idea }) => lookView(context, look, role, idea)),
    limit, notice: (!worn && kept?.hint) || kept?.notice || null,
    conflict: looks.length === 0
      ? result.conflict ? conflictView(context, result.conflict) : byAi ? null : { text: t("day.searchTooLongOpen"), fix: null }
      : null,
    worn: worn ?? null, itemCount: context.wardrobe.length,
    byAi, ask: byAi && looks.length === 0 && !result.conflict,
  };
}
