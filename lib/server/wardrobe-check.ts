import "server-only";
import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { comparisonSheet } from "@/lib/ai/image";
import { compareGarments } from "@/lib/ai/tasks";
import { items, itemWears, outfitRatings, sightings } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { isUnclear, type StoredRating } from "@/lib/domain/rating";
import { foundFacts, itemFacts, likeness, recognize, SURE, type Match } from "@/lib/domain/recognize";
import type { ScannedGarment } from "@/lib/ai/schemas";
import type { Crop } from "@/lib/domain/types";
import { processPhoto } from "@/lib/media/process";
import { loadItemPhoto } from "@/lib/media/store";
import { getProfile, localDay } from "@/lib/server/profile";
import { loadWardrobe } from "@/lib/server/wardrobe";

const MAX_SIGHTINGS = 1_000;
/** More rows make the pictures on the sheet too small to compare. */
const MAX_COMPARED = 6;

/** Every garment counts here, also one in the laundry: the question is what the person owns. */
export async function matchGarments(tx: Tx, garments: ScannedGarment[]): Promise<Match[]> {
  const own = (await loadWardrobe(tx)).map((g) => ({ id: g.id, facts: itemFacts(g) }));
  const seen = await tx.select().from(sightings).orderBy(desc(sightings.createdAt)).limit(MAX_SIGHTINGS);
  return recognize(garments.map(foundFacts), own, seen);
}

/** Reads one finished rating and locks it, so that two answers at the same time do not overwrite each other. */
async function lockRating(tx: Tx, ratingId: string): Promise<StoredRating | null> {
  const [row] = await tx.select({ result: outfitRatings.result }).from(outfitRatings)
    .where(and(eq(outfitRatings.id, ratingId), eq(outfitRatings.status, "done"))).for("update");
  return row?.result ?? null;
}
const store = (tx: Tx, ratingId: string, result: StoredRating) => tx.update(outfitRatings).set({ result }).where(eq(outfitRatings.id, ratingId));

export const decisionSchema = z.object({
  ratingId: z.uuid(), index: z.int().min(0).max(50),
  /** "reopen" takes back an automatic match. */
  decision: z.enum(["new", "owned", "skip", "never", "reopen"]), itemId: z.uuid().nullable(),
});
export type Decision = z.infer<typeof decisionSchema>;

/** Keeps what the person said about one garment on the photo, for this rating and for the next photos. False when something is gone. */
export async function decide(tx: Tx, userId: string, { ratingId, index, decision, itemId }: Decision): Promise<boolean> {
  const result = await lockRating(tx, ratingId);
  const detection = result?.detections?.[index];
  if (!result || !detection) return false;
  if (detection.decision === decision && detection.itemId === itemId) return true;
  const links = decision === "new" || decision === "owned";
  if (links && (!itemId || !(await tx.$count(items, eq(items.id, itemId))))) return false;

  const facts = foundFacts(detection.found);
  if (facts) {
    const remember = (verdict: "same" | "other" | "ignore", id: string | null) => tx.insert(sightings).values({ userId, itemId: id, verdict, facts });
    const own = new Set((await tx.select({ id: items.id }).from(items)).map((i) => i.id));
    if (links) {
      const old = await tx.select().from(sightings).where(and(eq(sightings.itemId, itemId!), eq(sightings.verdict, "other")));
      const wrong = old.filter((s) => (likeness(facts, s.facts) ?? 0) >= SURE).map((s) => s.id);
      if (wrong.length) await tx.delete(sightings).where(inArray(sightings.id, wrong));
      await remember("same", itemId);
    }
    // A new garment means: none of those that were offered.
    if (decision === "new") for (const id of detection.candidateIds) if (id !== itemId && own.has(id)) await remember("other", id);
    if (decision === "reopen" && detection.itemId && own.has(detection.itemId)) await remember("other", detection.itemId);
    if (decision === "never") await remember("ignore", null);
  }
  // Somebody who says that it is another garment did not wear this one.
  if (detection.itemId && detection.itemId !== (links ? itemId : null)) {
    await tx.delete(itemWears).where(and(eq(itemWears.ratingId, ratingId), eq(itemWears.itemId, detection.itemId)));
  }
  const rest = { ...detection };
  delete rest.decision;
  result.detections![index] = decision === "reopen"
    ? { ...rest, status: "uncertain", itemId: null, candidateIds: rest.candidateIds.filter((id) => id !== rest.itemId) }
    : { ...rest, decision, itemId: links ? itemId : null };
  await store(tx, ratingId, result);
  return true;
}

export const wornSchema = z.object({ ratingId: z.uuid(), /** "YYYY-MM-DD" */ day: z.iso.date(), /** Empty takes the record back. */ itemIds: z.array(z.uuid()).max(50) });
export type Worn = z.infer<typeof wornSchema>;

/**
 * Records recognised garments as worn on one day. A second answer for the same rating replaces the first, so nothing counts
 * twice. False when the day lies in the future or a garment does not belong to this rating.
 */
export async function recordWorn(tx: Tx, userId: string, { ratingId, day, itemIds }: Worn): Promise<boolean> {
  const result = await lockRating(tx, ratingId);
  if (!result) return false;
  const known = new Set(result.detections?.map((d) => d.itemId));
  const chosen = [...new Set(itemIds)];
  if (chosen.some((id) => !known.has(id)) || day > localDay((await getProfile(tx, userId)).timezone)) return false;
  if (chosen.length && (await tx.$count(items, inArray(items.id, chosen))) !== chosen.length) return false;
  await tx.delete(itemWears).where(eq(itemWears.ratingId, ratingId));
  if (chosen.length) await tx.insert(itemWears).values(chosen.map((itemId) => ({ userId, itemId, ratingId, wornOn: day })));
  return true;
}

const fraction = z.number().min(0).max(1);
/** Arrives as JSON next to the photo. */
export const questionsSchema = z.string().max(10_000).transform((json, ctx) => { try { return JSON.parse(json) as unknown; } catch { ctx.addIssue("invalid JSON"); return z.NEVER; } }).pipe(
  z.array(z.object({ index: z.int().min(0).max(50), crop: z.object({ x: fraction, y: fraction, width: fraction, height: fraction }), candidateIds: z.array(z.uuid()).min(1).max(3) })).min(1).max(12),
);
export type Question = z.infer<typeof questionsSchema>[number];

/**
 * One request that puts the cut-outs of a photo next to pictures of the candidates. Only certain answers come back; itemId null means
 * none of them. Null when there was nothing to compare: foreign garments and those without a picture fall away.
 */
export async function comparePictures(userId: string, photo: Buffer, questions: Question[], signal?: AbortSignal): Promise<{ index: number; itemId: string | null }[] | null> {
  const wanted = questions.flatMap((q) => q.candidateIds);
  if (!wanted.length) return null;
  const crops = new Map((await runAsUser(userId, (tx) => tx.select({ id: items.id, crop: items.crop }).from(items).where(inArray(items.id, wanted)))).map((i) => [i.id, i.crop]));
  const rows: { index: number; crop: Crop; pictures: { id: string; data: Buffer; crop: Crop | null }[] }[] = [];
  for (const { index, crop, candidateIds } of questions) {
    if (rows.length === MAX_COMPARED) break;
    const pictures: (typeof rows)[number]["pictures"] = [];
    for (const id of candidateIds) {
      const data = crops.has(id) ? await loadItemPhoto(userId, id) : null;
      if (data) pictures.push({ id, data, crop: crops.get(id)! });
    }
    if (pictures.length) rows.push({ index, crop, pictures });
  }
  if (!rows.length) return null;
  const sheet = await comparisonSheet(rows.map((r) => [{ data: photo, crop: r.crop }, ...r.pictures]));
  const answers = await compareGarments(userId, { sheet, candidates: rows.map((r) => r.pictures.length), signal });
  return answers.flatMap(({ row, same, certain }) => {
    const asked = rows[row - 1];
    const itemId = same === null ? null : asked?.pictures[same - 1]?.id;
    return certain && asked && itemId !== undefined ? [{ index: asked.index, itemId }] : [];
  });
}

/**
 * The comparison for a rating. Runs once per rating. It only changes what is suggested; the person still decides. Returns
 * whether anything was compared.
 */
export async function compareOpen(userId: string, ratingId: string, photo: Buffer, signal?: AbortSignal): Promise<boolean> {
  const full = (await processPhoto(photo)).find((p) => p.variant === "full")!.data;
  const open = await runAsUser(userId, async (tx) => {
    const result = await lockRating(tx, ratingId);
    if (!result?.detections || result.compared) return [];
    await store(tx, ratingId, { ...result, compared: true });
    return result.detections.flatMap((d, index) => (isUnclear(d) && d.found.crop ? [{ index, crop: d.found.crop, candidateIds: d.candidateIds }] : []));
  });
  const answers = await comparePictures(userId, full, open, signal);
  if (!answers) return false;
  await runAsUser(userId, async (tx) => {
    const result = await lockRating(tx, ratingId);
    if (!result?.detections) return;
    for (const { index, itemId } of answers) {
      const detection = result.detections[index];
      if (!detection || !isUnclear(detection)) continue;
      result.detections[index] = itemId
        ? { ...detection, status: "possible_match", seen: "same", candidateIds: [itemId, ...detection.candidateIds.filter((id) => id !== itemId)] }
        : { ...detection, seen: "none" };
    }
    await store(tx, ratingId, result);
  });
  return true;
}
