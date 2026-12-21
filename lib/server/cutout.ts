import "server-only";
import { and, eq } from "drizzle-orm";
import { AiError } from "@/lib/ai/errors";
import { consumeAiLimit } from "@/lib/ai/limits";
import { removeBackground } from "@/lib/ai/tasks";
import { items, media, mediaVariants } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { cropped, cutEvenBackground } from "@/lib/media/cutout";
import { BadImageError, processCutout } from "@/lib/media/process";
import { addVariant, readVariant } from "@/lib/media/store";

/** `picture` is a WebP as base64, or null when the background is too uneven to do without an AI. */
export type CutoutPreview = { mediaId: string; picture: string | null; aspect: number };

/** Makes a preview and stores nothing. Null when the garment or its photo is not there for this person. */
export async function previewCutout(userId: string, itemId: string, withAi: boolean): Promise<CutoutPreview | null> {
  const [row] = await runAsUser(userId, (tx) => tx.select({ mediaId: media.id, crop: items.crop }).from(items).innerJoin(media, eq(media.itemId, items.id)).where(eq(items.id, itemId)));
  if (!row) return null;
  await consumeAiLimit(userId, "pictures");
  const photo = await readVariant(userId, row.mediaId, "full");
  if (!photo) return null;
  const part = await (await cropped(photo.data, row.crop)).png().toBuffer();
  const cut = await cutEvenBackground(withAi ? await removeBackground(userId, part) : part).catch((error) => {
    // Whatever the model sent instead of a picture.
    if (withAi && !(error instanceof AiError)) throw new AiError("invalid_output");
    throw error;
  });
  const done = cut && (await processCutout(cut));
  if (!done && withAi) throw new AiError("edit_unsupported");
  return { mediaId: row.mediaId, picture: done?.data.toString("base64") ?? null, aspect: done ? done.width / done.height : 1 };
}

/** Puts the agreed cutout next to the photo, which stays. False when the photo was replaced in the meantime. */
export async function saveCutout(userId: string, itemId: string, mediaId: string, upload: Buffer, aiEdited: boolean): Promise<boolean> {
  const belongs = async (tx: Tx) => (await tx.$count(media, and(eq(media.id, mediaId), eq(media.itemId, itemId)))) > 0;
  // Asked again below, because the photo may change while the picture is read.
  if (!(await runAsUser(userId, belongs))) return false;
  await consumeAiLimit(userId, "pictures");
  const picture = await processCutout(upload);
  if (!picture) throw new BadImageError("cutout");
  return addVariant(userId, mediaId, picture, aiEdited, belongs);
}

/** Shows the photo again. */
export async function removeCutout(tx: Tx, itemId: string): Promise<void> {
  for (const { id } of await tx.select({ id: media.id }).from(media).where(eq(media.itemId, itemId))) {
    await tx.delete(mediaVariants).where(and(eq(mediaVariants.mediaId, id), eq(mediaVariants.variant, "cutout")));
  }
}
