import { contrastOf, harmonyOf, hexToLch, isNeutral, type Lch } from "@/lib/domain/color";
import { daysBetween, ROOM, type DayNeeds } from "@/lib/domain/day";
import type { Terms } from "@/lib/domain/style-profile";
import type { PairBook } from "@/lib/domain/rules";
import { canonical } from "@/lib/domain/vocabulary";
import { comboKey, type Garment, type Look, type Slot } from "@/lib/domain/types";

/** Taste as numbers. Everything here is visible and editable in the profile. */
export type Taste = {
  /** -2 = tone in tone, +2 = strong contrasts. */
  contrast: number;
  favoriteColors: string[];
  styleTags: string[];
  /** Learned weights in -1..1, keyed like "color:green", "tag:sporty", "item:<id>". */
  learned: ReadonlyMap<string, number>;
  /** Marks of the style profile. A mark is a wish; what is ruled out stands in the never terms. */
  marks?: { liked: Terms; avoided: Terms };
};

export type History = {
  today: string;
  /** combo key -> number of logged days */
  wornCombos: ReadonlyMap<string, number>;
  /** combo key -> thumbs */
  verdicts: ReadonlyMap<string, -1 | 1>;
};

export type Scorer = {
  needs: DayNeeds;
  taste: Taste;
  history: History;
  pairs: PairBook;
  colors: Map<string, Lch | null>;
  /** The search asks for the same garment and the same pair thousands of times. */
  garmentScores: Map<string, number>;
  pairScores: Map<string, Map<string, number>>;
};

export function createScorer(input: Omit<Scorer, "colors" | "garmentScores" | "pairScores">): Scorer {
  return { ...input, colors: new Map(), garmentScores: new Map(), pairScores: new Map() };
}

function colorOf(scorer: Scorer, garment: Garment): Lch | null {
  let lch = scorer.colors.get(garment.id);
  if (lch === undefined) {
    lch = garment.colorHex ? hexToLch(garment.colorHex) : null;
    scorer.colors.set(garment.id, lch);
  }
  return lch;
}

/** Unknown warmth counts as a middle value for the sum; reasons never mention it. */
export const garmentWarmth = (g: Garment) => g.warmth ?? 2.5;

const low = (value: string) => value.toLocaleLowerCase("de");

/** How well one garment suits the day and the person, regardless of the rest. Roughly -2..2. */
export function scoreGarment(scorer: Scorer, garment: Garment, slot: Slot): number {
  let score = scorer.garmentScores.get(garment.id);
  if (score === undefined) scorer.garmentScores.set(garment.id, (score = judgeGarment(scorer, garment, slot)));
  return score;
}

function judgeGarment(scorer: Scorer, garment: Garment, slot: Slot): number {
  const { needs, taste, history } = scorer;
  let score = 0;
  if (garment.formality !== null) score -= Math.abs(garment.formality - needs.formality) * 0.35;
  else score -= 0.25;

  if (slot === "outer" && needs.wet) score += garment.waterproof === true ? 1 : garment.waterproof === false ? -0.9 : -0.35;
  if (slot === "shoes" && needs.wet) score += garment.waterproof === true ? 0.6 : garment.waterproof === false ? -0.5 : -0.1;
  if (needs.commute === "bike" && garment.length === "long" && (slot === "outer" || slot === "dress" || slot === "bottom")) {
    if (garment.category !== "pants") score -= 0.6;
  }
  if (needs.commute === "bike" && garment.category === "skirt") score -= 0.3;

  const colorId = garment.colorName && low(canonical("colors", garment.colorName));
  if (colorId && taste.favoriteColors.some((c) => low(c) === colorId)) score += 0.35;
  const tags = garment.styleTags.map(low);
  score += Math.min(0.6, taste.styleTags.filter((t) => tags.includes(low(t))).length * 0.3);

  if (taste.marks) {
    const words = [colorId, garment.pattern && canonical("patterns", garment.pattern), garment.material && canonical("materials", garment.material), ...tags].flatMap((w) => (w ? [low(w)] : []));
    const kind = low(garment.subcategory ?? "");
    const hits = (terms: Terms) => terms.words.filter((w) => words.includes(w)).length + (terms.kinds.some((k) => kind.endsWith(k)) ? 1 : 0);
    score += Math.min(0.5, hits(taste.marks.liked) * 0.25) - Math.min(1.4, hits(taste.marks.avoided) * 0.7);
  }

  score += (taste.learned.get(`item:${garment.id}`) ?? 0) * 0.8;
  if (colorId) score += (taste.learned.get(`color:${colorId}`) ?? 0) * 0.6;
  for (const tag of tags) score += (taste.learned.get(`tag:${tag}`) ?? 0) * 0.4;
  score += (taste.learned.get("formality") ?? 0) * ((garment.formality ?? 3) - 3) * 0.2;

  if (garment.lastWornOn) {
    const days = daysBetween(garment.lastWornOn, history.today);
    // Trousers, jackets and shoes may return after a day; what touches the skin rests longer.
    const rest = slot === "top" || slot === "dress" ? 5 : 2;
    // The same day is also the day next to it in a plan. There even the favourite trousers change, but formal shoes may stay.
    if (days === 0 && rest === 2) score -= 1.2;
    else if (days >= 0 && days < rest) score -= 0.7 * (1 - days / rest);
  }
  score += Math.min(0.25, Math.log1p(garment.wearCount) * 0.08);
  return score;
}

/** How well two garments go together. Roughly -1..1.2. */
export function scorePair(scorer: Scorer, a: Garment, b: Garment): number {
  let row = scorer.pairScores.get(a.id);
  if (!row) scorer.pairScores.set(a.id, (row = new Map()));
  let score = row.get(b.id);
  if (score === undefined) row.set(b.id, (score = judgePair(scorer, a, b)));
  return score;
}

function judgePair(scorer: Scorer, a: Garment, b: Garment): number {
  const { taste, pairs } = scorer;
  let score = 0;
  const ca = colorOf(scorer, a);
  const cb = colorOf(scorer, b);
  if (ca && cb) {
    score += (harmonyOf(ca, cb) - 0.6) * 0.8;
    const wish = taste.contrast + (taste.learned.get("contrast") ?? 0) * 2;
    score += wish * 0.45 * (contrastOf(ca, cb) - 0.45);
  }
  const loud = (g: Garment) => g.pattern !== null && canonical("patterns", g.pattern) !== "plain";
  if (loud(a) && loud(b)) score -= 0.5;
  if (a.formality !== null && b.formality !== null) score -= Math.max(0, Math.abs(a.formality - b.formality) - 1) * 0.35;
  const fit = pairs.relation(a.id, b.id) ?? pairs.relation(b.id, a.id);
  if (fit === "fits_over") score += 0.15;
  return score;
}

/** What a look adds up to indoors, and what the outer layer adds outside. */
export function lookWarmth(look: Look, garments: ReadonlyMap<string, Garment>): { inside: number; outside: number } {
  let inside = 0;
  let outside = 0;
  for (const { slot, itemId } of look) {
    if (slot === "shoes" || slot === "accessory") continue;
    const warmth = garmentWarmth(garments.get(itemId)!);
    if (slot === "outer") outside = warmth * 1.4;
    else inside += slot === "dress" ? warmth * 1.8 : warmth;
  }
  return { inside, outside };
}

/** Warmth of the whole look, outside with the outer layer and inside without it. */
export function scoreWarmth(needs: DayNeeds, look: Look, garments: ReadonlyMap<string, Garment>): number {
  if (needs.warmthOutside === null || needs.warmthInside === null) return 0;
  const { inside, outside } = lookWarmth(look, garments);
  const cold = Math.max(0, needs.warmthOutside - (inside + outside));
  const hot = Math.max(0, inside - needs.warmthInside - 1.5);
  // On a warm day a layer that not even the coldest hour needs is only something to carry. A jacket against the rain is none.
  const spare = needs.weather && needs.weather[1].feels > ROOM ? Math.max(0, inside + (needs.wet ? 0 : outside) - needs.warmthOutside) : 0;
  return -(cold * 0.22 + hot * 0.3 + spare);
}

export function scoreLook(scorer: Scorer, look: Look, garments: ReadonlyMap<string, Garment>): number {
  let score = scoreWarmth(scorer.needs, look, garments);
  for (let i = 0; i < look.length; i++) {
    const a = garments.get(look[i].itemId)!;
    score += scoreGarment(scorer, a, look[i].slot);
    for (let j = i + 1; j < look.length; j++) {
      const weight = look[i].slot === "accessory" || look[j].slot === "accessory" ? 0.3 : 1;
      score += scorePair(scorer, a, garments.get(look[j].itemId)!) * weight;
    }
  }
  const verdict = scorer.history.verdicts.size > 0 && scorer.history.verdicts.get(comboKey(look.map((w) => w.itemId)));
  if (verdict) score += verdict * (verdict < 0 ? 3 : 0.8);
  return score;
}

export const isColorful = (garment: Garment) => garment.colorHex !== null && !isNeutral(hexToLch(garment.colorHex));
