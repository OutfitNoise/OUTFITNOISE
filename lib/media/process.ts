import "server-only";
import sharp, { type Sharp } from "sharp";

export type Variant = "full" | "card" | "thumb" | "cutout";
export type Picture = { variant: Variant; data: Buffer; width: number; height: number; mime: "image/webp" };

export class BadImageError extends Error {
  override readonly name = "BadImageError";
}

export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
/** For every picture that comes from outside, a provider's answer included. */
export const FOREIGN = { limitInputPixels: 40_000_000, failOn: "error", animated: false } as const;
const FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif"]);
/** Formats of a cutout. Above all no SVG, which is a program rather than a picture. */
const SEE_THROUGH = new Set(["png", "webp"]);
/** Our own unpacked PNG of 1600 px may be larger than an upload. */
const MAX_CUTOUT_BYTES = 16 * 1024 * 1024;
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
    const source = sharp(upload, FOREIGN);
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

/** What a model sends back may only be an ordinary picture. */
export async function assertPicture(image: Buffer): Promise<void> {
  const { format } = await sharp(image, FOREIGN).metadata();
  if (!FORMATS.has(format)) throw new BadImageError("format");
}

/** Takes a picture with a transparent background. Null when it removed nothing or everything. */
export async function processCutout(png: Buffer): Promise<Picture | null> {
  if (png.length > MAX_CUTOUT_BYTES) return null;
  try {
    const source = sharp(png, FOREIGN);
    const { hasAlpha, format } = await source.metadata();
    if (!hasAlpha || !SEE_THROUGH.has(format)) return null;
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
