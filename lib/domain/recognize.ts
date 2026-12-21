import { hexToLch } from "@/lib/domain/color";
import type { ScannedGarment } from "@/lib/ai/schemas";
import type { Garment, SecondaryColor } from "@/lib/domain/types";

/** What can be compared between a photo and the wardrobe. null = nobody knows. */
export type Facts = Pick<Garment, "category" | "subcategory" | "colorName" | "colorHex" | "pattern" | "length" | "layer"> & { secondary: string[]; brand: string | null; /** Missing in answers kept before it was read. */ lettering?: string | null };

export const itemFacts = (g: Garment & { secondaryColors: SecondaryColor[]; brand: string | null; lettering: string | null }): Facts => ({
  category: g.category, subcategory: g.subcategory, colorName: g.colorName, colorHex: g.colorHex, secondary: g.secondaryColors.map((c) => c.hex).slice(0, 4),
  pattern: g.pattern, brand: g.brand, length: g.length, layer: g.layer, lettering: g.lettering,
});
/** null when the model could not even name the kind of garment. Ratings stored before migration 0008 have no lettering. */
export const foundFacts = (g: ScannedGarment): Facts | null => g.category.value && {
  category: g.category.value, subcategory: g.subcategory.value, colorName: g.color.value?.name ?? null, colorHex: g.color.value?.hex ?? null,
  secondary: (g.secondaryColors.value ?? []).map((c) => c.hex).slice(0, 4), pattern: g.pattern.value, brand: g.brand.value, length: g.length.value, layer: g.layer.value, lettering: g.lettering?.value ?? null,
};

/** First values, to be checked against real photos. */
export const SURE = 0.92;
export const POSSIBLE = 0.7;
/** Two garments closer together than this cannot be told apart by facts. */
const LEAD = 0.05;
const MAX_CANDIDATES = 3;

const WEIGHT = { color: 4, kind: 3, pattern: 2, brand: 2, secondary: 1, length: 1, layer: 1 };
const TOTAL = Object.values(WEIGHT).reduce((a, b) => a + b, 0);

/** Not part of the total: most garments have none, and that must not make them less certain. */
const LETTERING = 3;

const plain = (s: string) => s.toLocaleLowerCase("de").replace(/[^\p{L}\p{N}]/gu, "");
/** Folds hide letters, so half of the shorter text is enough. */
function sameLettering(a: string, b: string): boolean {
  const [x, y] = [a, b].map((s) => new Set(s.split(/\s+/).map(plain).filter(Boolean)));
  const shared = [...x].filter((word) => y.has(word)).length;
  return plain(a).includes(plain(b)) || plain(b).includes(plain(a)) || shared >= Math.max(1, Math.min(x.size, y.size) / 2);
}
const partOf = (a: string, b: string) => a === b || a.endsWith(b) || b.endsWith(a);

/** Distance in OKLab. Photos of one garment in different light stay well below the distance of neighbouring colours. */
function colorGap(a: string, b: string): number {
  const [p, q] = [a, b].map((value) => {
    const { l, c, h } = hexToLch(value);
    const angle = (h * Math.PI) / 180;
    return [l, c * Math.cos(angle), c * Math.sin(angle)];
  });
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
const colorLikeness = (a: string, b: string) => Math.max(0, Math.min(1, 1 - (colorGap(a, b) - 0.05) / 0.15));

/** 0 to 1 from comparable facts only, null when there is nothing to compare. What a model thinks of its own certainty plays no part. */
export function likeness(a: Facts, b: Facts): number | null {
  if (a.category !== b.category) return 0;
  let sum = 0;
  let known = 0;
  let cap = 1;
  const add = (weight: number, value: number) => { sum += weight * value; known += weight; };
  if (a.colorHex && b.colorHex) {
    const same = colorLikeness(a.colorHex, b.colorHex);
    add(WEIGHT.color, same);
    // The same model in another colour is another garment.
    if (same < 0.2) cap = 0.5;
  }
  if (a.subcategory && b.subcategory) {
    const [x, y] = [plain(a.subcategory), plain(b.subcategory)];
    add(WEIGHT.kind, x === y ? 1 : partOf(x, y) ? 0.85 : 0.25);
    // People and models name a top in many ways, but a belt is never a ring.
    if (a.category === "accessory" && !partOf(x, y)) cap = Math.min(cap, 0.4);
  } else if (a.category === "accessory") return null;
  if (a.pattern && b.pattern) add(WEIGHT.pattern, plain(a.pattern) === plain(b.pattern) ? 1 : 0.2);
  if (a.brand && b.brand) {
    const [x, y] = [plain(a.brand), plain(b.brand)];
    const same = x.includes(y) || y.includes(x);
    add(WEIGHT.brand, same ? 1 : 0);
    if (!same) cap = 0.5;
  }
  if (a.lettering && b.lettering) {
    const same = sameLettering(a.lettering, b.lettering);
    add(LETTERING, same ? 1 : 0);
    // Front and back can carry different text, so this stays a question. It is never a sure match.
    if (!same) cap = Math.min(cap, 0.8);
  }
  if (a.secondary.length && b.secondary.length) add(WEIGHT.secondary, Math.max(...a.secondary.flatMap((x) => b.secondary.map((y) => colorLikeness(x, y)))));
  if (a.length && b.length) add(WEIGHT.length, a.length === b.length ? 1 : 0.3);
  if (a.layer && b.layer) add(WEIGHT.layer, a.layer === b.layer ? 1 : 0.5);
  // Few facts can make a match possible, never sure.
  return known ? Math.min(cap, (sum / known) * Math.min(1, 0.55 + (known / TOTAL) * 0.9)) : null;
}

export type MatchStatus = "matched" | "possible_match" | "new_item" | "uncertain" | "ignored";
export type Match = { status: MatchStatus; itemId: string | null; candidateIds: string[] };
export type Owned = { id: string; facts: Facts };
export type Sighting = { itemId: string | null; verdict: "same" | "other" | "ignore"; facts: Facts };

/**
 * Says for every garment on a photo whether it is already in the wardrobe. "matched" needs an item that the person has
 * confirmed on a photo before, a high likeness and no twin nearby. Everything else is a question.
 */
export function recognize(found: (Facts | null)[], own: Owned[], sightings: Sighting[]): Match[] {
  const taken = new Set<string>();
  return found.map((facts): Match => {
    if (!facts) return { status: "uncertain", itemId: null, candidateIds: [] };
    const close = (s: Sighting) => (likeness(facts, s.facts) ?? 0) >= SURE;
    if (sightings.some((s) => s.verdict === "ignore" && close(s))) return { status: "ignored", itemId: null, candidateIds: [] };
    const rejected = new Set(sightings.filter((s) => s.verdict === "other" && close(s)).map((s) => s.itemId));
    const scored = own.filter((o) => !rejected.has(o.id)).flatMap((o) => {
      const seen = sightings.filter((s) => s.verdict === "same" && s.itemId === o.id && s.facts.category === facts.category);
      // A photo can show another kind than the closet says; then only the person's own confirmation counts.
      if (o.facts.category !== facts.category && !seen.length) return [];
      const scores = [o.facts, ...seen.map((s) => s.facts)].map((f) => likeness(facts, f)).filter((n) => n !== null);
      return [{ id: o.id, confirmed: seen.length > 0, score: scores.length ? Math.max(...scores) : null }];
    });
    const ranked = scored.filter((s) => s.score !== null && s.score >= POSSIBLE).sort((a, b) => b.score! - a.score!);
    const [best, second] = ranked;
    // Garments nobody has described cannot be ruled out, so they come last.
    const candidateIds = [...ranked, ...scored.filter((s) => s.score === null)].slice(0, MAX_CANDIDATES).map((s) => s.id);
    if (best && best.confirmed && best.score! >= SURE && !taken.has(best.id) && (!second || best.score! - second.score! >= LEAD)) {
      taken.add(best.id);
      return { status: "matched", itemId: best.id, candidateIds };
    }
    return { status: best ? "possible_match" : candidateIds.length ? "uncertain" : "new_item", itemId: null, candidateIds };
  });
}
