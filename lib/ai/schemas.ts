import { z } from "zod";
import { ITEM_CATEGORIES } from "@/lib/domain/types";

// Every schema accepts plain JSON types and cleans up in transforms, so its input side can be sent as a JSON schema.

/** What the model says about one attribute. Unknown never carries a value. */
export type Judged<T> = { value: T; certainty: "recognized" | "estimated" } | { value: null; certainty: "unknown" };

export const SEASONS = ["frühling", "sommer", "herbst", "winter"] as const;
export type Season = (typeof SEASONS)[number];

const UNKNOWN = { value: null, certainty: "unknown" } as const;
const MEANS_UNKNOWN = /^(unbekannt|unklar|unknown|n\/a|keine angabe|[-–?])?$/i;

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

const color = z.object({ name: word(40), hex });
const words = (max: number) => z.array(word(30)).transform((list) => [...new Set(list.filter(Boolean))].slice(0, max));
const seasons = z
  .array(z.string().meta({ enum: [...SEASONS] }))
  .transform((list) => SEASONS.filter((season) => list.some((entry) => entry.trim().toLocaleLowerCase("de") === season)));

const noneIsUnknown = <T>(found: Judged<T[]>): Judged<T[]> => (found.value?.length ? found : UNKNOWN);

export const itemAnalysisSchema = z
  .object({
    // Required, so that an unrelated JSON object is not mistaken for "everything unknown".
    category: judged(z.enum(ITEM_CATEGORIES)),
    layer: attribute(z.enum(["base", "mid"])),
    subcategory: attribute(text(60)),
    color: attribute(color),
    /** An empty list is an answer here: there are no further colours. */
    secondaryColors: attribute(z.array(color).transform((list) => list.slice(0, 4))),
    pattern: attribute(word(40)),
    // Neither the fabric nor a membrane can be proven by a photo.
    material: attribute(text(60), "estimated"),
    warmth: attribute(scale(5)),
    formality: attribute(scale(5)),
    waterproof: attribute(z.boolean(), "estimated"),
    length: attribute(z.enum(["short", "regular", "long"])),
    seasons: attribute(seasons).transform(noneIsUnknown),
    styleTags: attribute(words(6)).transform(noneIsUnknown),
    detail: attribute(text(80)),
  })
  .transform((analysis) => ({ ...analysis, layer: analysis.category.value === "top" ? analysis.layer : UNKNOWN }));
export type ItemAnalysis = z.output<typeof itemAnalysisSchema>;

const criterion = z.object({
  /** null = "nicht beurteilbar" */
  score: scale(10).nullable(),
  note: text(300),
});
const itemId = text(64).nullable().default(null).transform((id) => id || null);

export const ratingResultSchema = z
  .object({
    overall: scale(10).nullable(),
    criteria: z.object({ fit: criterion, color: criterion, occasion: criterion, coherence: criterion }),
    strengths: z.array(text(200)).transform((list) => list.filter(Boolean).slice(0, 5)),
    /** Most effective change first. Empty when nothing is worth changing. */
    changes: z
      .array(z.object({ text: text(400), outItemId: itemId, inItemId: itemId }))
      .transform((list) => list.filter((change) => change.text).slice(0, 5)),
  })
  .transform((result) => ({
    ...result,
    overall: Object.values(result.criteria).every((c) => c.score === null) ? null : result.overall,
  }));
export type RatingResult = z.output<typeof ratingResultSchema>;

export const rerankResultSchema = z.object({
  looks: z
    .array(z.object({ itemIds: z.array(text(64)), title: text(60), reason: text(240) }))
    .transform((list) => list.slice(0, 3)),
});
export type RerankResult = z.output<typeof rerankResultSchema>;
