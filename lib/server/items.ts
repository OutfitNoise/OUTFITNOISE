import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { enqueueAnalysis, type EnqueueResult } from "@/lib/ai/analysis-worker";
import { mergeAnalysis } from "@/lib/ai/merge-analysis";
import { itemAnalysisSchema } from "@/lib/ai/schemas";
import { items, learnedPreferences, media } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { shopUrl } from "@/lib/domain/shop-url";
import { ATTRIBUTES, ITEM_CATEGORIES, type Attribute, type Provenance } from "@/lib/domain/types";
import { processPhoto } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { getProfile } from "@/lib/server/profile";

const optionalText = (max: number) => z.string().trim().max(max).transform((v) => v || null).nullable();
const hex = z.string().regex(/^#[0-9a-f]{6}$/i).transform((v) => v.toLowerCase());
const scale = z.int().min(1).max(5).nullable();
const price = z.int().min(0).max(100_000_00).nullable();
const shopLink = z.string().trim().max(2000).nullable().transform((typed, context) => {
  if (!typed) return null;
  const url = shopUrl(typed);
  if (!url) context.addIssue({ code: "custom", message: "shop_url" });
  return url;
});
const tags = z.array(z.string().trim().min(1).max(30)).max(12);

export const itemEditSchema = z.object({
  name: z.string().trim().max(80),
  category: z.enum(ITEM_CATEGORIES),
  layer: z.enum(["base", "mid"]).nullable(),
  subcategory: optionalText(60),
  colorName: optionalText(40),
  colorHex: hex.nullable(),
  pattern: optionalText(40),
  material: optionalText(60),
  warmth: scale,
  formality: scale,
  waterproof: z.boolean().nullable(),
  length: z.enum(["short", "regular", "long"]).nullable(),
  seasons: z.array(z.enum(["frühling", "sommer", "herbst", "winter"])).max(4),
  styleTags: tags,
  detail: optionalText(80),
  brand: optionalText(60),
  shopUrl: shopLink,
  priceCents: price,
  neverWear: z.boolean(),
});
export type ItemEdit = z.infer<typeof itemEditSchema>;

/** What a person decided about a garment found on an outfit photo, next to what the model said about it. */
export const foundItemSchema = z.object({
  analysis: itemAnalysisSchema,
  name: z.string().trim().max(80),
  layer: z.enum(["base", "mid"]).nullable(),
  subcategory: optionalText(60),
  material: optionalText(60),
  brand: optionalText(60),
  shopUrl: shopLink,
  priceCents: price,
});
export type FoundItem = z.output<typeof foundItemSchema>;

function foundColumns(category: (typeof ITEM_CATEGORIES)[number], found: FoundItem): Partial<typeof items.$inferInsert> {
  const { analysis, name, brand, shopUrl, priceCents } = found;
  const columns = mergeAnalysis({ category, provenance: {} }, analysis);
  const provenance: Provenance = { ...columns.provenance };
  const layer = category === "top" ? (found.layer ?? "base") : null;
  for (const [attribute, value] of [["layer", layer], ["subcategory", found.subcategory], ["material", found.material]] as const) {
    if (value === (columns[attribute] ?? null)) continue;
    if (value === null) delete provenance[attribute];
    else provenance[attribute] = "confirmed";
  }
  return {
    ...columns, layer, subcategory: found.subcategory, material: found.material, provenance, name, brand, shopUrl, priceCents,
    analysisStatus: "done",
  };
}

const COLUMN_ATTRIBUTE: Partial<Record<keyof ItemEdit, Attribute>> = {
  layer: "layer", subcategory: "subcategory", colorName: "color", colorHex: "color", pattern: "pattern", material: "material",
  warmth: "warmth", formality: "formality", waterproof: "waterproof", length: "length", seasons: "seasons", styleTags: "styleTags",
  detail: "detail",
};

/** Changed values count as confirmed by hand, emptied ones as unknown again. Untouched guesses stay guesses. */
export async function updateItem(tx: Tx, itemId: string, edit: ItemEdit): Promise<boolean> {
  const [row] = await tx.select().from(items).where(eq(items.id, itemId)).for("update");
  if (!row) return false;
  const provenance: Provenance = { ...row.provenance };
  for (const [column, attribute] of Object.entries(COLUMN_ATTRIBUTE) as [keyof ItemEdit, Attribute][]) {
    const [before, after] = [row[column], edit[column]];
    if (JSON.stringify(before) === JSON.stringify(after)) continue;
    if (after === null || (Array.isArray(after) && after.length === 0)) delete provenance[attribute];
    else provenance[attribute] = "confirmed";
  }
  const layer = edit.category === "top" ? (edit.layer ?? "base") : null;
  await tx.update(items).set({ ...edit, layer, provenance, version: sql`${items.version} + 1`, updatedAt: new Date() }).where(eq(items.id, itemId));
  return true;
}

/** "Stimmt so": everything that is currently shown becomes confirmed. */
export async function confirmItem(tx: Tx, itemId: string): Promise<void> {
  const [row] = await tx.select().from(items).where(eq(items.id, itemId)).for("update");
  if (!row) return;
  const provenance = Object.fromEntries(ATTRIBUTES.filter((a) => row.provenance[a]).map((a) => [a, "confirmed"])) as Provenance;
  await tx.update(items).set({ provenance, version: sql`${items.version} + 1`, updatedAt: new Date() }).where(eq(items.id, itemId));
}

export async function setAvailability(tx: Tx, itemId: string, availability: "available" | "laundry" | "lent"): Promise<void> {
  await tx.update(items).set({ availability, version: sql`${items.version} + 1`, updatedAt: new Date() }).where(eq(items.id, itemId));
}

/** Rows vanish now, so access ends now. The files follow through the deletion queue. */
export async function deleteItem(tx: Tx, itemId: string): Promise<void> {
  await tx.delete(items).where(eq(items.id, itemId));
  await tx.delete(learnedPreferences).where(eq(learnedPreferences.key, `item:${itemId}`));
}

export type UploadResult = { itemId: string; analysis: EnqueueResult | "exists" };

/** Repeating the same upload key returns the first result instead of a second garment. `found` is already analysed. */
export async function createItemFromPhoto(
  userId: string, input: { uploadKey: string; category: (typeof ITEM_CATEGORIES)[number]; photo: Buffer; found?: FoundItem },
): Promise<UploadResult> {
  const existing = await runAsUser(userId, async (tx) => {
    await getProfile(tx, userId);
    return findUpload(tx, userId, input.uploadKey);
  });
  if (existing) return { itemId: existing, analysis: "exists" };
  const pictures = await processPhoto(input.photo);
  try {
    return await storePictures(userId, pictures, async (tx) => {
      const [{ id }] = await tx.insert(items)
        .values({ userId, uploadKey: input.uploadKey, category: input.category, layer: input.category === "top" ? "base" : null, ...(input.found && foundColumns(input.category, input.found)) })
        .returning({ id: items.id });
      return { owner: { itemId: id }, result: { itemId: id, analysis: input.found ? "exists" : await enqueueAnalysis(tx, userId, id) } };
    });
  } catch (error) {
    const winner = await runAsUser(userId, (tx) => findUpload(tx, userId, input.uploadKey));
    if (winner) return { itemId: winner, analysis: "exists" };
    throw error;
  }
}

async function findUpload(tx: Tx, userId: string, uploadKey: string): Promise<string | undefined> {
  const [row] = await tx.select({ id: items.id }).from(items).where(and(eq(items.userId, userId), eq(items.uploadKey, uploadKey)));
  return row?.id;
}

export async function setCrop(tx: Tx, itemId: string, crop: { x: number; y: number; width: number; height: number } | null): Promise<void> {
  await tx.update(items).set({ crop, updatedAt: new Date() }).where(eq(items.id, itemId));
}

export const itemMediaId = async (tx: Tx, itemId: string) =>
  (await tx.select({ id: media.id }).from(media).where(eq(media.itemId, itemId)))[0]?.id ?? null;
