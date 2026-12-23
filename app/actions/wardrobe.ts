"use server";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { enqueueAnalysis } from "@/lib/ai/analysis-worker";
import { removeCutout } from "@/lib/server/cutout";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { confirmItem, deleteItem, itemEditSchema, setAvailability, setCrop, updateItem, type ItemEdit } from "@/lib/server/items";
import { wearHistory } from "@/lib/server/outfits";
import { loadWardrobe } from "@/lib/server/wardrobe";

const id = z.uuid();

export async function loadWardrobeAction() {
  return withUserTransaction((tx) => loadWardrobe(tx));
}
export async function updateItemAction(itemId: string, edit: ItemEdit): Promise<{ ok: boolean; text?: string }> {
  const parsed = itemEditSchema.safeParse(edit);
  if (!parsed.success) return { ok: false, text: (await getT())("errors.itemInvalid") };
  const found = await withUserTransaction((tx) => updateItem(tx, id.parse(itemId), parsed.data));
  return found ? { ok: true } : { ok: false, text: (await getT())("errors.itemGone") };
}
export async function confirmItemAction(itemId: string) {
  await withUserTransaction((tx) => confirmItem(tx, id.parse(itemId)));
}
export async function setAvailabilityAction(itemId: string, availability: "available" | "laundry" | "lent") {
  const value = z.enum(["available", "laundry", "lent"]).parse(availability);
  await withUserTransaction((tx) => setAvailability(tx, id.parse(itemId), value));
}
export async function deleteItemAction(itemId: string) {
  await withUserTransaction((tx) => deleteItem(tx, id.parse(itemId)));
}
export async function analyzeItemAction(itemId: string) {
  return withUserTransaction((tx, userId) => enqueueAnalysis(tx, userId, id.parse(itemId)));
}
const part = z.number().min(0).max(1);
const cropSchema = z.object({ x: part, y: part, width: part.min(0.1), height: part.min(0.1) }).refine((c) => c.x + c.width <= 1.001 && c.y + c.height <= 1.001);
export async function setCropAction(itemId: string, crop: z.input<typeof cropSchema> | null) {
  await withUserTransaction((tx) => setCrop(tx, id.parse(itemId), crop && cropSchema.parse(crop)));
}
export async function removeCutoutAction(itemId: string) {
  await withUserTransaction((tx) => removeCutout(tx, id.parse(itemId)));
}
export async function wearHistoryAction(itemId: string) {
  return withUserTransaction((tx) => wearHistory(tx, id.parse(itemId)));
}
