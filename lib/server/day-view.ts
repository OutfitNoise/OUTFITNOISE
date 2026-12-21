import "server-only";
import { desc, eq } from "drizzle-orm";
import { outfits, wearLog } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { OCCASIONS, type OccasionId } from "@/lib/domain/day";
import { differenceNote, explainLook, garmentLabel, SLOT_LABEL, type LookNotes } from "@/lib/domain/explain";
import { blockOf, checkLook, lookDistance, MIN_DISTANCE, type Block } from "@/lib/domain/rules";
import { repair, suggest, type Conflict, type Role } from "@/lib/domain/search";
import { slotOf, type Crop, type ItemCategory, type Look, type Slot } from "@/lib/domain/types";
import { weatherLine } from "@/lib/domain/weather";
import type { DayContext, WeatherSource } from "@/lib/server/day-context";
import type { WardrobeItem } from "@/lib/server/wardrobe";

/** What the browser needs to draw one garment. No private fields beyond that. */
export type PieceView = {
  id: string; slot: Slot; category: ItemCategory; label: string; brand: string | null; detail: string | null; mediaId: string | null; cutout: boolean;
  aspect: number | null; crop: Crop | null; colorHex: string | null; long: boolean;
};
export type OptionView = PieceView & { note: string | null };
export type SwapView =
  | { kind: "replace"; options: OptionView[]; removable: boolean }
  | { kind: "preview"; look: PieceView[]; changes: { slot: Slot; from: string; to: string | null }[] }
  | { kind: "none"; text: string };
export type LookView = {
  key: string; role: Role | "current" | "idea"; pieces: PieceView[]; notes: LookNotes;
  /** Ready-made answers for a tap on each piece, so that the tray opens without waiting. */
  swaps: Record<string, SwapView>;
};
export type Fix =
  | { kind: "release"; itemId: string; label: string; button: string }
  | { kind: "waive_outer"; button: string }
  | { kind: "unpin"; button: string }
  | { kind: "add"; button: string };
export type DayView = {
  day: string; weatherLine: string | null; weatherSource: WeatherSource;
  hours: { part: string; temperature: number; rain: boolean; windy: boolean }[];
  occasion: OccasionId; eveningOccasion: OccasionId | null; note: string;
  pinned: PieceView | null;
  looks: LookView[];
  /** Why there are fewer than three looks, or what changed since the last visit. */
  limit: string | null; notice: string | null;
  conflict: { text: string; fix: Fix | null } | null;
  worn: { id: string; lookKey: string } | null;
  itemCount: number;
  /** The person switched on extra ideas from their AI provider. */
  wantsIdea: boolean;
};

const BLOCK_TEXT: Record<Block, string> = {
  never_wear: "steht auf „Trage ich nie“", never_term: "steht auf „Trage ich nie“", lent: "ist verliehen",
  laundry: "ist in der Wäsche", not_today: "hast du für heute abgelehnt",
};
const PLURAL = /schuhe|sneaker|boots|stiefel|sandalen|jeans$/i;
/** "ist" or "sind" after a garment name. */
const verb = (label: string, text: string) => (PLURAL.test(label) ? text.replace(/^ist /, "sind ").replace(/^steht /, "stehen ") : text);
export const blockText = (g: WardrobeItem, block: Block) => `${garmentLabel(g)} ${verb(garmentLabel(g), BLOCK_TEXT[block])}`;

export function pieceView(g: WardrobeItem, slot: Slot = slotOf(g)): PieceView {
  return {
    id: g.id, slot, category: g.category, label: garmentLabel(g), brand: g.brand, detail: g.detail, mediaId: g.mediaId, cutout: g.hasCutout,
    aspect: g.aspect, crop: g.crop, colorHex: g.colorHex, long: g.length === "long",
  };
}

const MAX_OPTIONS = 8;
/** [nothing else is free, nothing free fits] */
const NO_REPLACEMENT: Record<Slot, [string, string]> = {
  top: ["Kein anderes Oberteil", "Kein freies Oberteil"], mid: ["Kein anderer Pullover", "Kein freier Pullover"],
  outer: ["Keine andere Jacke", "Keine freie Jacke"], bottom: ["Keine andere Hose", "Keine freie Hose"],
  dress: ["Kein anderes Kleid", "Kein freies Kleid"], shoes: ["Kein anderes Paar Schuhe", "Kein freies Paar Schuhe"],
  accessory: ["Kein anderes Accessoire", "Kein freies Accessoire"],
};

function swapView(context: DayContext, look: Look, itemId: string): SwapView {
  const current = context.byId.get(itemId)!;
  const result = repair(context.search, look, itemId);
  if (result.kind === "preview") {
    return { kind: "preview", look: piecesOf(context, result.look), changes: result.changes };
  }
  if (result.kind === "none") {
    const [nothingElse, nothingFitting] = NO_REPLACEMENT[result.slot];
    const text =
      result.reason === "pinned" ? `${garmentLabel(current)} ist dein festes Teil. Löse es oben, wenn du es tauschen willst.`
      : !result.proven ? "Die Suche hat zu lange gedauert. Versuch es noch einmal."
      : result.reason === "nothing_free" ? `${nothingElse} ist heute frei. Schau im Closet nach Teilen in der Wäsche.`
      : `${nothingFitting} passt zu den übrigen Teilen.`;
    return { kind: "none", text };
  }
  return {
    kind: "replace",
    removable: result.options.length === 0,
    options: result.options.slice(0, MAX_OPTIONS).map((id) => {
      const g = context.byId.get(id)!;
      return { ...pieceView(g), note: differenceNote(g, current, context.needs) };
    }),
  };
}

const DRAW_ORDER: Slot[] = ["bottom", "dress", "top", "mid", "outer", "shoes", "accessory"];
const piecesOf = (context: DayContext, look: Look): PieceView[] =>
  [...look].sort((a, b) => DRAW_ORDER.indexOf(a.slot) - DRAW_ORDER.indexOf(b.slot)).map((w) => pieceView(context.byId.get(w.itemId)!, w.slot));

export function lookView(context: DayContext, look: Look, role: LookView["role"]): LookView {
  return {
    key: look.map((w) => w.itemId).sort().join("+"), role, pieces: piecesOf(context, look),
    notes: explainLook({
      look, garments: context.byId, needs: context.needs, pairs: context.pairs,
      wornCombos: context.search.history.wornCombos, favoriteColors: context.search.taste.favoriteColors,
    }),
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

/** The first thing that speaks against wearing this look now, as a sentence. */
export function objection(context: DayContext, look: Look, requireOuter = false): string | null {
  const [violation] = checkLook(look, {
    garments: context.byId, restrictions: context.search.restrictions, pairs: context.pairs, needsOuter: requireOuter && context.needs.needsOuter,
  });
  if (!violation) return null;
  const name = (id: string) => garmentLabel(context.byId.get(id)!);
  switch (violation.kind) {
    case "blocked": return `${blockText(context.byId.get(violation.itemId)!, violation.block)}.`;
    case "forbidden_pair": return `${name(violation.itemIds[0])} und ${name(violation.itemIds[1])} trägst du nicht zusammen.`;
    case "missing_slot": return `Es fehlt noch: ${SLOT_LABEL[violation.slot]}.`;
    case "slot_taken": return `Zwei Teile belegen dieselbe Stelle: ${SLOT_LABEL[violation.slot]}.`;
    default: return "Diese Auswahl ist nicht mehr gültig.";
  }
}

function conflictView(context: DayContext, conflict: Conflict): DayView["conflict"] {
  const { pinnedId } = context.plan;
  const pinned = pinnedId ? context.byId.get(pinnedId) : undefined;
  const pinnedBlock = pinned ? blockOf(pinned, context.search.restrictions) : null;
  const missing = conflict.slots.map((s) => SLOT_LABEL[s]).join(" und ");
  const text =
    conflict.reason === "pinned_blocked" && pinned && pinnedBlock ? `${blockText(pinned, pinnedBlock)}.`
    : conflict.reason === "missing_slot" ? `Für einen vollständigen Look fehlt heute: ${missing}.`
    : "Die freien Teile schließen sich nach deinen Angaben gegenseitig aus.";
  const fix = conflict.relaxation;
  if (!fix) return { text, fix: conflict.reason === "missing_slot" ? { kind: "add", button: "Teil hinzufügen" } : null };
  if (fix.kind === "waive_outer") return { text, fix: { kind: "waive_outer", button: "Look ohne Jacke zeigen" } };
  if (fix.kind === "unpin") return { text, fix: { kind: "unpin", button: "Festes Teil lösen" } };
  const g = context.byId.get(fix.itemId)!;
  return {
    text: `${text} ${fix.itemId === pinnedId ? "" : `${blockText(g, fix.block)}.`}`.trim(),
    fix: { kind: "release", itemId: fix.itemId, label: garmentLabel(g), button: fix.block === "not_today" ? "Heute doch erlauben" : "Ist wieder da" },
  };
}

/** The current choice of the day, repaired when a garment has become unavailable in the meantime. */
function currentLook(context: DayContext): { look: Look; notice: string | null } | null {
  let look = context.plan.currentLook ? toLook(context, context.plan.currentLook) : null;
  if (!look) return null;
  const notices: string[] = [];
  for (const worn of [...look]) {
    const g = context.byId.get(worn.itemId)!;
    const block = blockOf(g, context.search.restrictions);
    if (!block || !look.some((w) => w.itemId === worn.itemId)) continue;
    const result = repair(context.search, look, worn.itemId);
    if (result.kind === "none") return null;
    look = result.look;
    const replacements = result.changes.map((c) => (c.to ? garmentLabel(context.byId.get(c.to)!) : null)).filter(Boolean).join(" und ");
    notices.push(`${blockText(g, block)}.${replacements ? ` Jetzt: ${replacements}.` : " Alles andere ist geblieben."}`);
  }
  const { pinnedId } = context.plan;
  if (pinnedId && !look.some((w) => w.itemId === pinnedId)) return null;
  return objection(context, look) ? null : { look, notice: notices.join(" ") || null };
}

export async function buildDayView(tx: Tx, context: DayContext, options: { waiveOuter?: boolean; wantsIdea?: boolean } = {}): Promise<DayView> {
  const { plan } = context;
  const result = suggest({ ...context.search, waiveOuter: options.waiveOuter });
  const chosen = currentLook(context);
  const looks: { look: Look; role: LookView["role"] }[] = result.suggestions.map(({ look, role }) => ({ look, role }));
  if (chosen) {
    // The person's own choice stays in front; alternatives must still be real alternatives to it.
    const others = looks.filter((l) => lookDistance(l.look, chosen.look) >= MIN_DISTANCE).slice(0, 2);
    looks.splice(0, looks.length, { look: chosen.look, role: "current" }, ...others);
  }
  const limit =
    looks.length > 0 && looks.length < 3 && !chosen
      ? !result.proven ? "Mehr Looks waren in der kurzen Suchzeit nicht zu finden."
        : result.scarceSlots.length > 0
          ? `Mehr ${looks.length === 1 ? "Looks" : "verschiedene Looks"} gibt es heute nicht. ${result.scarceSlots.length > 1 ? "Je nur" : "Nur"} ein Teil ist frei: ${result.scarceSlots.map((s) => SLOT_LABEL[s]).join(", ")}.`
          : "Mehr deutlich verschiedene Looks gibt dein Closet heute nicht her."
      : null;
  const [worn] = await tx.select({ id: wearLog.id, lookKey: outfits.comboKey }).from(wearLog)
    .innerJoin(outfits, eq(outfits.id, wearLog.outfitId)).where(eq(wearLog.wornOn, context.day)).orderBy(desc(wearLog.createdAt)).limit(1);
  const pinned = plan.pinnedId ? context.byId.get(plan.pinnedId) : undefined;
  return {
    day: context.day,
    weatherLine: context.weather ? weatherLine(context.weather) : null,
    weatherSource: context.weatherSource,
    hours: (context.weather ?? []).map((p) => ({ part: p.part, temperature: p.temperature, rain: p.rain, windy: p.windy })),
    occasion: plan.occasion, eveningOccasion: plan.eveningOccasion, note: plan.note,
    pinned: pinned ? pieceView(pinned) : null,
    looks: looks.map(({ look, role }) => lookView(context, look, role)),
    limit, notice: chosen?.notice ?? null,
    conflict: looks.length === 0
      ? result.conflict ? conflictView(context, result.conflict) : { text: "Die Suche hat zu lange gedauert. Das heißt nicht, dass nichts passt.", fix: null }
      : null,
    worn: worn ?? null, itemCount: context.wardrobe.length,
    wantsIdea: options.wantsIdea ?? false,
  };
}

export const occasionLabel = (id: OccasionId) => OCCASIONS[id].label;
