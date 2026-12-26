import "server-only";
import { isDeepStrictEqual } from "node:util";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { enqueueAnalysis, type EnqueueResult } from "@/lib/ai/analysis-worker";
import { mergeAnalysis } from "@/lib/ai/merge-analysis";
import { itemAnalysisSchema } from "@/lib/ai/schemas";
import { items, learnedPreferences, media } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { COLORS } from "@/lib/domain/labels";
import { shopUrl } from "@/lib/domain/shop-url";
import { ATTRIBUTES, ITEM_CATEGORIES, knownFit, MAX_COLORS, SEASONS, type Attribute, type Provenance } from "@/lib/domain/types";
import { canonical } from "@/lib/domain/vocabulary";
import type { VocabularyKind } from "@/lib/domain/words";
import { processPhoto } from "@/lib/media/process";
import { storePictures } from "@/lib/media/store";
import { getProfile } from "@/lib/server/profile";

const optionalText = (max: number) => z.string().trim().max(max).transform((v) => v || null).nullable();
/** Known words of any language become ids, own words stay. */
const term = (kind: VocabularyKind, max: number) => optionalText(max).transform((word) => word && canonical(kind, word));
const hex = z.string().regex(/^#[0-9a-f]{6}$/i).transform((v) => v.toLowerCase());
const scale = z.int().min(1).max(5).nullable();
const price = z.int().min(0).max(100_000_00).nullable();
const shopLink = z.string().trim().max(2000).nullable().transform((typed, context) => {
  if (!typed) return null;
  const url = shopUrl(typed);
  if (!url) context.addIssue({ code: "custom", message: "shop_url" });
  return url;
});
const colors = z.array(z.object({ name: z.string().trim().min(1).max(40).transform((word) => canonical("colors", word)), hex })).max(MAX_COLORS);
const tags = z.array(z.string().trim().min(1).max(30)).max(12);

export const itemEditSchema = z.object({
  name: z.string().trim().max(80),
  category: z.enum(ITEM_CATEGORIES),
  layer: z.enum(["base", "mid"]).nullable(),
  subcategory: optionalText(60),
  colorName: term("colors", 40),
  colorHex: hex.nullable(),
  secondaryColors: colors,
  printColors: colors,
  pattern: term("patterns", 40),
  material: term("materials", 60),
  fit: optionalText(40).transform((word) => word && knownFit(word)),
  warmth: scale,
  formality: scale,
  waterproof: z.boolean().nullable(),
  length: z.enum(["short", "regular", "long"]).nullable(),
  seasons: z.array(z.enum(SEASONS)).max(4),
  styleTags: tags,
  detail: optionalText(80),
  lettering: optionalText(80),
  notes: optionalText(600),
  brand: optionalText(60),
  size: optionalText(20),
  shopUrl: shopLink,
  priceCents: price,
  neverWear: z.boolean(),
});
export type ItemEdit = z.infer<typeof itemEditSchema>;

/** Read from the shop page in this browser a moment ago. */
const product = z.object({
  name: optionalText(80), sku: optionalText(60), gtin: z.string().regex(/^\d{8,14}$/).nullable(), color: optionalText(80), priceCents: price,
}).transform((facts) => ({ ...facts, readAt: new Date().toISOString() })).nullable();

/**
 * What a person decided about a new garment, next to what a model or a shop said about it. A value that is missing here is
 * left to the analysis, null means that the person emptied it. Without `analysis` the photo is still to be read.
 */
export const foundItemSchema = itemEditSchema.omit({ category: true }).partial().extend({
  analysis: itemAnalysisSchema.nullable().default(null),
  product: product.default(null),
});
export type FoundItem = z.output<typeof foundItemSchema>;

function foundColumns(category: (typeof ITEM_CATEGORIES)[number], found: FoundItem): Partial<typeof items.$inferInsert> {
  const { analysis, product, layer: chosenLayer, ...decided } = found;
  const read = analysis ? mergeAnalysis({ category, provenance: {}, brand: null }, analysis) : {};
  const layer = category === "top" ? (chosenLayer ?? read.layer ?? "base") : null;
  // Without an analysis or an answer the layer stays open for the analysis to find out.
  const provenance = decidedBy({ ...read, layer: read.layer ?? null }, { ...decided, ...((analysis || chosenLayer) && { layer }) }, read.provenance ?? {});
  const color = read.colorName || decided.colorName ? {} : shopColor(product?.color);
  if (color.colorName) provenance.color = "confirmed";
  return { ...read, ...decided, ...color, layer, provenance, product, ...(analysis && { analysisStatus: "done" as const }) };
}

/** Only a colour with a known shade is of use here. "Black/White" stays with the facts of the shop. */
function shopColor(name: string | null | undefined): { colorName?: string; colorHex?: string } {
  const known = name && COLORS.find(([color]) => color === canonical("colors", name));
  return known ? { colorName: known[0], colorHex: known[1] } : {};
}

export const shopFactsSchema = z.object({ name: z.string().trim().max(80), brand: optionalText(60), material: term("materials", 60), shopUrl: shopLink.pipe(z.string()), product });
export type ShopFacts = z.output<typeof shopFactsSchema>;

/** Adds what a shop says to an own garment. Whatever the person has typed or confirmed stays. False when the garment is gone. */
async function addShopFacts(tx: Tx, itemId: string, { name, brand, material, shopUrl, product }: ShopFacts): Promise<boolean> {
  const [row] = await tx.select().from(items).where(eq(items.id, itemId)).for("update");
  if (!row) return false;
  const provenance: Provenance = { ...row.provenance };
  const takeMaterial = material !== null && provenance.material !== "confirmed";
  if (takeMaterial) provenance.material = "confirmed";
  const color = row.colorName ? {} : shopColor(product?.color);
  if (color.colorName) provenance.color = "confirmed";
  await tx.update(items).set({
    name: row.name || name, brand: row.brand ?? brand, ...(takeMaterial && { material }), ...color, provenance, shopUrl,
    // A shop that did not answer this time takes nothing away.
    product: product ?? (shopUrl === row.shopUrl ? row.product : null),
    version: sql`${items.version} + 1`, updatedAt: new Date(),
  }).where(eq(items.id, itemId));
  return true;
}

class ItemGone extends Error {}
/** With a photo, that picture replaces the old one in the same transaction. */
export async function connectProduct(userId: string, itemId: string, facts: ShopFacts, photo: Buffer | null): Promise<boolean> {
  if (!photo) return runAsUser(userId, (tx) => addShopFacts(tx, itemId, facts));
  return swapPicture(userId, itemId, photo, (tx) => addShopFacts(tx, itemId, facts));
}

/** Only the picture changes. Everything known about the garment and the days it was worn stay. False when it is gone. */
export const replacePhoto = (userId: string, itemId: string, photo: Buffer): Promise<boolean> =>
  swapPicture(userId, itemId, photo, async (tx) =>
    (await tx.update(items).set({ version: sql`${items.version} + 1`, updatedAt: new Date() }).where(eq(items.id, itemId)).returning({ id: items.id })).length > 0);

/** Section and cut-out belong to the old picture and go with it. `change` says whether the garment is still there. */
async function swapPicture(userId: string, itemId: string, photo: Buffer, change: (tx: Tx) => Promise<boolean>): Promise<boolean> {
  const pictures = await processPhoto(photo);
  try {
    return await storePictures(userId, pictures, async (tx) => {
      if (!(await change(tx))) throw new ItemGone();
      await setCrop(tx, itemId, null);
      return { owner: { itemId }, result: true };
    });
  } catch (error) {
    if (error instanceof ItemGone) return false;
    throw error;
  }
}

const COLUMN_ATTRIBUTE: Partial<Record<keyof ItemEdit, Attribute>> = {
  layer: "layer", subcategory: "subcategory", colorName: "color", colorHex: "color", secondaryColors: "secondaryColors", printColors: "printColors",
  pattern: "pattern", material: "material", fit: "fit",
  warmth: "warmth", formality: "formality", waterproof: "waterproof", length: "length", seasons: "seasons", styleTags: "styleTags",
  detail: "detail", lettering: "lettering",
};

/** Changed values count as confirmed by hand, emptied ones as unknown again. Untouched guesses stay guesses. */
function decidedBy(before: Partial<Record<keyof ItemEdit, unknown>>, after: Partial<ItemEdit>, known: Provenance): Provenance {
  const provenance = { ...known };
  for (const [column, attribute] of Object.entries(COLUMN_ATTRIBUTE) as [keyof ItemEdit, Attribute][]) {
    const [old, now] = [before[column], after[column]];
    const empty = now === null || (Array.isArray(now) && now.length === 0);
    if (now === undefined || isDeepStrictEqual(old, now) || (empty && (old === undefined || old === null))) continue;
    if (empty) delete provenance[attribute];
    else provenance[attribute] = "confirmed";
  }
  return provenance;
}

export async function updateItem(tx: Tx, itemId: string, edit: ItemEdit): Promise<boolean> {
  const [row] = await tx.select().from(items).where(eq(items.id, itemId)).for("update");
  if (!row) return false;
  const provenance = decidedBy(row, edit, row.provenance);
  const layer = edit.category === "top" ? (edit.layer ?? "base") : null;
  await tx.update(items).set({ ...edit, layer, provenance, ...(edit.shopUrl !== row.shopUrl && { product: null }), version: sql`${items.version} + 1`, updatedAt: new Date() }).where(eq(items.id, itemId));
  return true;
}

/** "That is right": everything that is currently shown becomes confirmed. */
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
      return { owner: { itemId: id }, result: { itemId: id, analysis: input.found?.analysis ? "exists" : await enqueueAnalysis(tx, userId, id) } };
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
