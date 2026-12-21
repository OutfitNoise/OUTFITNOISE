import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { access, mkdir, open as openFile, readdir, rename, stat, unlink } from "node:fs/promises";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { aad, open, seal } from "@/lib/crypto/seal";
import { appPool } from "@/lib/db/pools";
import { media, mediaVariants } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";
import type { Picture, Variant } from "@/lib/media/process";

export class StorageFullError extends Error {
  override readonly name = "StorageFullError";
}

const FILE_NAME = /^[0-9a-f]{32}\.bin$/;
const IV = 12;
const TAG = 16;
const ORPHAN_AGE_MS = 60 * 60 * 1000;

/** Names come only from the database and must match the pattern, so no request can ever shape a path. */
function fileOf(name: string): string {
  if (!FILE_NAME.test(name)) throw new Error("invalid media file name");
  return path.join(path.resolve(env().mediaRoot), name);
}

const binding = (userId: string, mediaId: string, variant: Variant, keyVersion: number) =>
  aad("media", userId, mediaId, variant, keyVersion);

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const remove = (file: string) => unlink(file).catch((error) => { if (!isMissing(error)) throw error; });

/** Encrypted from the first byte on disk; the final name appears only when the file is complete. */
async function writeSealed(name: string, content: Buffer): Promise<void> {
  const target = fileOf(name);
  const temporary = `${target}.tmp`;
  try {
    await mkdir(path.dirname(target), { recursive: true });
    const handle = await openFile(temporary, "wx", 0o600);
    try {
      await handle.writeFile(content);
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, target);
  } catch (error) {
    await remove(temporary).catch(() => {});
    const code = (error as NodeJS.ErrnoException).code;
    throw code === "ENOSPC" || code === "EDQUOT" ? new StorageFullError() : error;
  }
}

/** Also makes uploads of one person wait for each other, so that two of them cannot pass on the same old sum. */
async function assertQuota(tx: Tx, userId: string, added: number): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
  const [{ used }] = await tx.select({ used: sql<string>`coalesce(sum(${mediaVariants.bytes}), 0)` }).from(mediaVariants);
  if (Number(used) + added > env().mediaQuotaBytes) throw new StorageFullError();
}

export type MediaOwner = { itemId: string } | { ratingId: string };

/**
 * Adds one variant to a stored picture, replacing the one of the same kind. `allowed` runs in the same transaction and
 * decides whether the picture still belongs where the person saw it.
 */
export async function addVariant(userId: string, mediaId: string, picture: Picture, aiEdited: boolean, allowed: (tx: Tx) => Promise<boolean>): Promise<boolean> {
  const { current, keys } = env().mediaKeys;
  const fileName = `${randomBytes(16).toString("hex")}.bin`;
  const sealed = seal(keys.get(current)!, picture.data, binding(userId, mediaId, picture.variant, current));
  let kept = false;
  try {
    await writeSealed(fileName, Buffer.concat([sealed.iv, sealed.authTag, sealed.ciphertext]));
    kept = await runAsUser(userId, async (tx) => {
      await assertQuota(tx, userId, picture.data.length);
      if (!(await allowed(tx))) return false;
      await tx.delete(mediaVariants).where(and(eq(mediaVariants.mediaId, mediaId), eq(mediaVariants.variant, picture.variant)));
      await tx.insert(mediaVariants).values({
        userId, mediaId, variant: picture.variant, fileName, mime: picture.mime, bytes: picture.data.length, width: picture.width, height: picture.height, aiEdited, keyVersion: current,
      });
      return true;
    });
    return kept;
  } finally {
    if (!kept) await remove(fileOf(fileName)).catch(() => {});
  }
}

/**
 * Writes all files first, then lets `work` and the media rows commit together. When anything fails, the files go
 * again; if even that fails, the orphan sweep finds them.
 */
export async function storePictures<T>(
  userId: string,
  pictures: Picture[],
  work: (tx: Tx) => Promise<{ owner: MediaOwner; result: T }>,
): Promise<T> {
  const mediaId = randomUUID();
  const { current, keys } = env().mediaKeys;
  const files = pictures.map((p) => ({ ...p, fileName: `${randomBytes(16).toString("hex")}.bin` }));
  try {
    for (const file of files) {
      const sealed = seal(keys.get(current)!, file.data, binding(userId, mediaId, file.variant, current));
      await writeSealed(file.fileName, Buffer.concat([sealed.iv, sealed.authTag, sealed.ciphertext]));
    }
    return await runAsUser(userId, async (tx) => {
      await assertQuota(tx, userId, files.reduce((n, f) => n + f.data.length, 0));
      const { owner, result } = await work(tx);
      if ("itemId" in owner) await tx.delete(media).where(eq(media.itemId, owner.itemId));
      await tx.insert(media).values({ id: mediaId, userId, ...owner });
      await tx.insert(mediaVariants).values(
        files.map((f) => ({
          userId, mediaId, variant: f.variant, fileName: f.fileName, mime: f.mime, bytes: f.data.length, width: f.width,
          height: f.height, keyVersion: current,
        })),
      );
      return result;
    });
  } catch (error) {
    await Promise.allSettled(files.map((f) => remove(fileOf(f.fileName))));
    throw error;
  }
}

/** Null for unknown and for foreign ids alike. Throws when the file was changed or the key is wrong. */
export async function readVariant(
  userId: string, mediaId: string, variant: Variant,
): Promise<{ data: Buffer; mime: string } | null> {
  const row = await runAsUser(userId, async (tx) => {
    const [found] = await tx.select().from(mediaVariants)
      .where(and(eq(mediaVariants.userId, userId), eq(mediaVariants.mediaId, mediaId), eq(mediaVariants.variant, variant)));
    return found;
  });
  if (!row) return null;
  const key = env().mediaKeys.keys.get(row.keyVersion);
  if (!key) throw new Error("media key version is not configured");
  let raw: Buffer;
  try {
    // O_NOFOLLOW: a symlink planted on the volume is not followed (not available on Windows development machines).
    const handle = await openFile(fileOf(row.fileName), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      raw = await handle.readFile();
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (isMissing(error)) return null; // deleted between the query and the read
    throw error;
  }
  const sealed = { iv: raw.subarray(0, IV), authTag: raw.subarray(IV, IV + TAG), ciphertext: raw.subarray(IV + TAG) };
  return { data: open(key, sealed, binding(userId, mediaId, variant, row.keyVersion)), mime: row.mime };
}

export async function loadItemPhoto(userId: string, itemId: string): Promise<Buffer | null> {
  const found = await runAsUser(userId, (tx) => tx.select({ id: media.id }).from(media).where(eq(media.itemId, itemId)));
  return found[0] ? ((await readVariant(userId, found[0].id, "full"))?.data ?? null) : null;
}

/** Unlinks files whose rows are gone. Repeatable: the queue entry disappears only after the file did. */
export async function drainDeletedFiles(): Promise<number> {
  const { rows } = await appPool().query<{ file_name: string }>("SELECT file_name FROM app.media_gc ORDER BY queued_at LIMIT 500");
  for (const { file_name } of rows) {
    await remove(fileOf(file_name));
    await appPool().query("DELETE FROM app.media_gc WHERE file_name = $1", [file_name]);
  }
  return rows.length;
}

/** Finds leftovers of crashed uploads: files older than an hour that no row knows. */
export async function sweepOrphans(now = Date.now()): Promise<number> {
  const root = path.resolve(env().mediaRoot);
  const old: string[] = [];
  for (const name of await readdir(root).catch(() => [] as string[])) {
    if (!/^[0-9a-f]{32}\.bin(\.tmp)?$/.test(name)) continue;
    const info = await stat(path.join(root, name)).catch(() => null);
    if (info && now - info.mtimeMs > ORPHAN_AGE_MS) old.push(name);
  }
  let removed = 0;
  for (let i = 0; i < old.length; i += 500) {
    const batch = old.slice(i, i + 500);
    const { rows } = await appPool().query<{ name: string }>("SELECT known_media_files AS name FROM app.known_media_files($1)", [batch]);
    const known = new Set(rows.map((r) => r.name));
    for (const name of batch.filter((n) => !known.has(n))) {
      await remove(path.join(root, name));
      removed++;
    }
  }
  return removed;
}

export async function mediaRootIsWritable(): Promise<boolean> {
  return access(path.resolve(env().mediaRoot), constants.R_OK | constants.W_OK).then(() => true, () => false);
}
