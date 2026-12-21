import "server-only";
import sharp from "sharp";
import type { Crop } from "@/lib/domain/types";

const MAX_EDGE = 1024;

/** What a provider gets to see: small, upright, without metadata. JPEG because some local servers cannot read WebP. */
export const prepareImage = (image: Buffer, edge = MAX_EDGE): Promise<Buffer> =>
  sharp(image)
    .rotate()
    .resize(edge, edge, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();

/** A plain red square. Its colour can only be named by a model that really receives the picture. */
export const probeImage = (): Promise<Buffer> =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: "#e01010" } }).jpeg().toBuffer();

const CELL = 256;
const GAP = 12;
/** One row per question: the cut-out of the photo on the left, then the candidates. Only cut-outs, never the whole photo. */
export async function comparisonSheet(rows: { data: Buffer; crop: Crop | null }[][], cell = CELL): Promise<Buffer> {
  const tiles = await Promise.all(rows.flatMap((row, y) => row.map(async ({ data, crop }, x) => {
    const { width, height } = await sharp(data).metadata();
    const at = { left: Math.min(width - 1, Math.floor((crop?.x ?? 0) * width)), top: Math.min(height - 1, Math.floor((crop?.y ?? 0) * height)) };
    const size = { width: Math.max(1, Math.min(width - at.left, Math.round((crop?.width ?? 1) * width))), height: Math.max(1, Math.min(height - at.top, Math.round((crop?.height ?? 1) * height))) };
    const input = await sharp(data).extract({ ...at, ...size }).resize(cell, cell, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
    // The wider gap after the first picture separates question and candidates.
    return { input, left: GAP + x * (cell + GAP) + (x ? 2 * GAP : 0), top: GAP + y * (cell + GAP) };
  })));
  const columns = Math.max(...rows.map((row) => row.length));
  return sharp({ create: { width: 3 * GAP + columns * (cell + GAP), height: GAP + rows.length * (cell + GAP), channels: 3, background: "#555555" } })
    .composite(tiles).jpeg({ quality: 85 }).toBuffer();
}
