import "server-only";
import sharp, { type Sharp } from "sharp";

export type Variant = "full" | "card" | "thumb" | "cutout";
export type Picture = { variant: Variant; data: Buffer; width: number; height: number; mime: "image/webp" };

export class BadImageError extends Error {
  override readonly name = "BadImageError";
}

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif"]);
const EDGE: Record<Exclude<Variant, "cutout">, number> = { full: 1600, card: 800, thumb: 320 };

async function encode(source: Sharp, variant: Variant, edge: number): Promise<Picture> {
  const { data, info } = await source
    .clone()
    .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: variant === "full" ? 82 : 78 })
    .toBuffer({ resolveWithObject: true });
  return { variant, data, width: info.width, height: info.height, mime: "image/webp" };
}

/** Decodes and re-encodes, so only pixels survive: no metadata, no GPS, no active content, no renamed files. */
export async function processPhoto(upload: Buffer): Promise<Picture[]> {
  if (upload.length === 0 || upload.length > MAX_UPLOAD_BYTES) throw new BadImageError("size");
  try {
    const source = sharp(upload, { limitInputPixels: MAX_PIXELS, failOn: "error", animated: false });
    const { format, width, height } = await source.metadata();
    if (!FORMATS.has(format) || width < 32 || height < 32) throw new BadImageError("format");
    // One decode for all sizes; also forces a complete read, so truncated files fail here.
    const upright = await source.rotate().resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).toColourspace("srgb").png().toBuffer();
    const base = sharp(upright);
    return await Promise.all((["full", "card", "thumb"] as const).map((v) => encode(base, v, EDGE[v])));
  } catch (error) {
    throw error instanceof BadImageError ? error : new BadImageError("unreadable");
  }
}

/** Takes a picture with a transparent background. Null when it removed nothing or everything. */
export async function processCutout(png: Buffer): Promise<Picture | null> {
  try {
    const source = sharp(png, { limitInputPixels: MAX_PIXELS });
    const { hasAlpha } = await source.metadata();
    if (!hasAlpha) return null;
    // stats() looks at the file, not at steps chained before it; alpha is the last channel.
    const alpha = (await source.stats()).channels.at(-1)!;
    // A trimmed square bag is almost solid, so any see-through part counts.
    if (alpha.mean < 255 * 0.03 || alpha.min > 250) return null;
    const trimmed = await source.clone().trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 8 }).png().toBuffer();
    return await encode(sharp(trimmed), "cutout", 1200);
  } catch {
    return null;
  }
}
