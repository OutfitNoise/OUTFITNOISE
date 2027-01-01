import { CRITERIA, type CriterionId } from "@/lib/domain/rating";
import { z } from "zod";
import { MATCHES } from "@/lib/domain/product-search";
import { MAX_TRIP_DAYS } from "@/lib/domain/trip";
import type { Part, PicturedGarment } from "@/lib/domain/recreate";
import { canonical } from "@/lib/domain/vocabulary";
import type { VocabularyKind } from "@/lib/domain/words";
import { ITEM_CATEGORIES, knownFit, MAX_COLORS, MIN_CROP, SEASONS, type Crop } from "@/lib/domain/types";

// Every schema accepts plain JSON types and cleans up in transforms, so its input side can be sent as a JSON schema.

/** What the model says about one attribute. Unknown never carries a value. */
export type Judged<T> = { value: T; certainty: "recognized" | "estimated" } | { value: null; certainty: "unknown" };


const UNKNOWN = { value: null, certainty: "unknown" } as const;
const MEANS_UNKNOWN = /^(unknown|unclear|not (visible|specified)|none given|unbekannt|unklar|keine angabe|n\/a|[-–?])?$/i;

const text = (max: number) => z.string().transform((value) => value.trim().replace(/\s+/g, " ").slice(0, max).trim());
const word = (max: number) => text(max).transform((value) => value.toLocaleLowerCase("de"));
const scale = (max: number) => z.number().transform(Math.round).pipe(z.number().min(1).max(max));
const hex = z
  .string()
  .transform((value) => {
    const digits = value.trim().toLowerCase().replace(/^#/, "");
    return `#${digits.length === 3 ? digits.replace(/./g, "$&$&") : digits}`;
  })
  .pipe(z.string().regex(/^#[0-9a-f]{6}$/));

function judged<T>(value: z.ZodType<T>, best: "recognized" | "estimated" = "recognized") {
  return z
    .object({ value: value.nullable(), certainty: z.enum(["recognized", "estimated", "unknown"]) })
    .transform((found): Judged<T> => {
      if (found.value === null || found.certainty === "unknown") return UNKNOWN;
      if (typeof found.value === "string" && MEANS_UNKNOWN.test(found.value)) return UNKNOWN;
      return { value: found.value, certainty: best === "estimated" ? "estimated" : found.certainty };
    });
}

/** An attribute the model left out is simply unknown. */
const attribute = <T>(value: z.ZodType<T>, best?: "recognized" | "estimated") => judged(value, best).default(UNKNOWN);

/** Known words become ids, whatever language the model or an older app used. */
const term = (kind: VocabularyKind, max: number) => text(max).transform((value) => canonical(kind, value));
const color = z.object({ name: word(40).transform((name) => canonical("colors", name)), hex });
const words = (max: number) => z.array(word(30)).transform((list) => [...new Set(list.filter(Boolean))].slice(0, max));
const seasons = z
  .array(z.string().meta({ enum: [...SEASONS] }))
  .transform((list) => SEASONS.filter((season) => list.some((entry) => canonical("seasons", entry) === season)));

const noneIsUnknown = <T>(found: Judged<T[]>): Judged<T[]> => (found.value?.length ? found : UNKNOWN);

const onlyRead = (found: Judged<string>): Judged<string> => (found.certainty === "recognized" ? found : UNKNOWN);

const attributes = {
  // Required, so that an unrelated JSON object is not mistaken for "everything unknown".
  category: judged(z.enum(ITEM_CATEGORIES)),
  layer: attribute(z.enum(["base", "mid"])),
  subcategory: attribute(text(60)),
  color: attribute(color),
  /** An empty list is an answer here: there are no further colours. */
  secondaryColors: attribute(z.array(color).transform((list) => list.slice(0, MAX_COLORS))),
  /** Only what is printed, embroidered or sewn on. */
  printColors: attribute(z.array(color).transform((list) => list.slice(0, MAX_COLORS))),
  pattern: attribute(term("patterns", 40)),
  // Neither the fabric nor a membrane can be proven by a photo.
  material: attribute(term("materials", 60), "estimated"),
  fit: attribute(text(40).transform(knownFit)),
  warmth: attribute(scale(5)),
  formality: attribute(scale(5)),
  waterproof: attribute(z.boolean(), "estimated"),
  length: attribute(z.enum(["short", "regular", "long"])),
  seasons: attribute(seasons).transform(noneIsUnknown),
  styleTags: attribute(words(6)).transform(noneIsUnknown),
  detail: attribute(text(80)),
  // Read letter by letter or not at all.
  lettering: attribute(text(80)).transform(onlyRead),
  /** From a visible logo or label. A guess from the cut is no brand. */
  brand: attribute(text(60)).transform(onlyRead),
};
const onlyTopsHaveLayers = <T extends { category: Judged<string>; layer: Judged<"base" | "mid"> }>(analysis: T): T =>
  analysis.category.value === "top" ? analysis : { ...analysis, layer: UNKNOWN };

export const itemAnalysisSchema = z.object(attributes).transform(onlyTopsHaveLayers);
export type ItemAnalysis = z.output<typeof itemAnalysisSchema>;

const PADDING = 0.02;
/** Edges in thousandths of the picture, as models are used to; plain fractions are understood too. Null when unusable. */
export function toCrop(box: { left: number; top: number; right: number; bottom: number } | null): Crop | null {
  if (!box) return null;
  const edges = [box.left, box.top, box.right, box.bottom];
  const highest = Math.max(...edges);
  if (Math.min(...edges) < 0 || highest > 1000 || box.right <= box.left || box.bottom <= box.top) return null;
  const unit = highest <= 1 ? 1 : 1000;
  const side = (from: number, to: number) => {
    const size = Math.min(1, Math.max(MIN_CROP, (to - from) / unit + 2 * PADDING));
    const start = Math.min(1 - size, Math.max(0, (from + to) / unit / 2 - size / 2));
    return [start, size];
  };
  const [[x, width], [y, height]] = [side(box.left, box.right), side(box.top, box.bottom)];
  return { x, y, width, height };
}

const edge = z.number();
export const MAX_SCANNED = 16;
const scanned = z
  .object({
    ...attributes,
    box: z.object({ left: edge, top: edge, right: edge, bottom: edge }).nullable().default(null),
  })
  .transform(({ box, ...garment }) => ({ ...onlyTopsHaveLayers(garment), crop: toCrop(box) }));
const scannedList = z.array(scanned).transform((list) => list.slice(0, MAX_SCANNED));
export const outfitScanSchema = z.object({ garments: scannedList });
export type ScannedGarment = z.output<typeof scanned>;

const criterion = z.object({
  /** null = cannot be judged */
  score: scale(10).nullable(),
  note: text(300),
});
const orNothing = text(300).nullable().default(null).transform((value) => value || null);

/** What the model answers about one outfit photo. The wardrobe check reads `garments`; a flaw there must not cost the rating. */
export const ratingAnswerSchema = z
  .object({
    overall: scale(10).nullable(),
    summary: text(500).default(""),
    criteria: z.object(Object.fromEntries(CRITERIA.map((id) => [id, criterion])) as Record<CriterionId, typeof criterion>),
    strengths: z.array(text(200)).transform((list) => list.filter(Boolean).slice(0, 5)),
    /** Most effective change first. Empty when nothing is worth changing. */
    changes: z
      .array(z.object({
        text: text(400), kind: z.enum(["styling", "accessory", "swap"]),
        /** Position in `garments`, starting at 1. */
        outGarment: z.number().nullable().default(null),
        inItemId: text(64).nullable().default(null).transform((id) => id || null),
      }))
      .transform((list) => list.filter((change) => change.text).slice(0, 6)),
    alternative: z.object({ itemIds: z.array(text(64)), reason: text(300) }).nullable().default(null),
    shopping: orNothing,
    garments: scannedList.catch([]),
  })
  .transform((result) => ({
    ...result,
    overall: Object.values(result.criteria).every((c) => c.score === null) ? null : result.overall,
  }));
export type RatingAnswer = z.output<typeof ratingAnswerSchema>;

/** Rows of the comparison sheet. `same` is the position of the candidate, starting at 1. */
export const comparisonSchema = z.object({ rows: z.array(z.object({ row: z.number(), same: z.number().nullable(), certain: z.boolean() })) });
export type Comparison = z.output<typeof comparisonSchema>;

const orUnknown = (max: number) => text(max).nullable().default(null).transform((value) => (value && !MEANS_UNKNOWN.test(value) ? value : null));
/** What the model picked out of a web search. Every address is still checked. */
export const foundProductsSchema = z.object({
  products: z.array(z.object({ url: text(2_000), name: orUnknown(80), brand: orUnknown(60), color: orUnknown(80) })).transform((list) => list.slice(0, 10)),
});
export type FoundProduct = z.output<typeof foundProductsSchema>["products"][number];
/** `number` is the place of the product on the sheet, starting at 1. */
export const productVerdictSchema = z.object({ products: z.array(z.object({ number: z.number(), match: z.enum(MATCHES), reason: text(200) })) });
export type ProductVerdict = z.output<typeof productVerdictSchema>["products"][number];

export const proposedLookSchema = z.object({
  /** These come before the texts, so that the model plans and doubts before it praises. Never shown. */
  idea: text(400).default(""), itemIds: z.array(text(64)), weakness: text(400).default(""), score: z.number().default(7),
  title: text(60), reason: text(600),
});
export type ProposedLook = z.output<typeof proposedLookSchema>;
/** More than the person gets to see: the model reviews its own proposals, and only the good ones are shown. */
export const MOST_LOOKS = 8;
export const looksAnswerSchema = z.object({ looks: z.array(proposedLookSchema).transform((list) => list.slice(0, MOST_LOOKS)) });
/** One look per day. The days are numbers, so that no date leaves the server. */
export const weekLookSchema = proposedLookSchema.omit({ score: true }).extend({ day: z.number() });
export type ProposedWeekLook = z.output<typeof weekLookSchema>;
export const weekAnswerSchema = z.object({ looks: z.array(weekLookSchema).transform((list) => list.slice(0, 2 * MAX_TRIP_DAYS)) });

/** One garment of a look in a picture: what is needed to find its counterpart in the closet. */
export const picturedSchema = z.object({
  name: text(60), category: z.enum(ITEM_CATEGORIES), layer: z.enum(["base", "mid"]).nullable().catch(null), subcategory: orUnknown(60),
  color: color.nullable().catch(null), pattern: term("patterns", 40).nullable().catch(null),
}).transform(({ name, category, layer, subcategory, color, pattern }): PicturedGarment => ({
  name, facts: { category, layer: category === "top" ? layer : null, subcategory, colorName: color?.name ?? null, colorHex: color?.hex ?? null, secondary: [], pattern: pattern || null, brand: null, length: null },
}));
const part = z.object({ garment: z.number().nullable().default(null), itemId: text(64).nullable().default(null), match: z.enum(["close", "similar"]).catch("similar"), note: text(160).default("") });
export const recreatedLookSchema = z.object({
  idea: text(400).default(""),
  // A garment without an own piece is missing. One piece cannot be worn twice.
  parts: z.array(part).transform((list): Part[] => list.flatMap(({ itemId, ...rest }, i) => (itemId && list.findIndex((other) => other.itemId === itemId) === i ? [{ itemId, ...rest }] : [])).slice(0, 12)),
  weakness: text(400).default(""), title: text(60), reason: text(600),
});
export type ProposedRecreation = z.output<typeof recreatedLookSchema>;
export const MAX_PICTURED = 12;
export const MOST_RECREATED = 4;
/** `garments` stands first: the looks refer to it while the answer is still being written. */
export const recreationSchema = z.object({
  garments: z.array(picturedSchema).transform((list) => list.slice(0, MAX_PICTURED)),
  looks: z.array(recreatedLookSchema).transform((list) => list.slice(0, MOST_RECREATED)),
});

const ids = z.array(text(64)).transform((list) => [...new Set(list.filter(Boolean))].slice(0, 12));
export const chatAnswerSchema = z.object({
  reply: text(1_500).refine((reply) => reply.length > 0, "must not be empty"),
  looks: z.array(z.object({ itemIds: ids, title: text(60), reason: text(600) })).transform((list) => list.slice(0, 4)),
  /** Garments of the look on the table that the person wants to keep, or no longer has to keep. */
  keep: ids, release: ids,
  remember: orNothing,
  brand: z.object({ itemId: text(64), brand: text(60) }).nullable().default(null),
});
/** What inspiration pictures have in common. Callers match it with the questions of the style profile. */
export const inspirationSchema = z.object({
  findings: z.array(z.object({ feature: text(30), value: text(40), pictures: z.number().catch(1).transform(Math.round) })).transform((list) => list.slice(0, 60)),
  notes: z.array(text(200)).default([]).transform((list) => [...new Set(list.filter(Boolean))].slice(0, 3)),
});
export type Inspiration = z.output<typeof inspirationSchema>;
export type ChatAnswer = z.output<typeof chatAnswerSchema>;
export type LooksAnswer = z.output<typeof looksAnswerSchema>;
