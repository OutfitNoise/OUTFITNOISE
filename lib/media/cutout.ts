import "server-only";
import sharp from "sharp";
import type { Crop } from "@/lib/domain/types";
import { assertPicture, FOREIGN } from "@/lib/media/process";

const EDGE = 1600;
/** How far a colour channel may be away from the background and still belong to it. */
const NEAR = 20;
/** Share of the border that must show the same colour. A garment may touch the border a little. */
const EVEN = 0.85;

/** The chosen part of a photo. */
export async function cropped(data: Buffer, crop: Crop | null) {
  const { width, height } = await sharp(data).metadata();
  const at = { left: Math.min(width - 1, Math.floor((crop?.x ?? 0) * width)), top: Math.min(height - 1, Math.floor((crop?.y ?? 0) * height)) };
  const size = { width: Math.max(1, Math.min(width - at.left, Math.round((crop?.width ?? 1) * width))), height: Math.max(1, Math.min(height - at.top, Math.round((crop?.height ?? 1) * height))) };
  return sharp(data).extract({ ...at, ...size });
}

/**
 * Removes an even background without any AI, starting at the border, so the garment keeps its own pixels. Returns the
 * picture as it is when it is transparent already, and null when the background is not even.
 */
export async function cutEvenBackground(image: Buffer): Promise<Buffer | null> {
  await assertPicture(image);
  const { data, info: { width, height } } = await sharp(image, FOREIGN).resize(EDGE, EDGE, { fit: "inside", withoutEnlargement: true }).toColourspace("srgb").ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const total = width * height;
  const border: number[] = [];
  for (let x = 0; x < width; x++) border.push(x, total - width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, (y + 1) * width - 1);
  const png = () => sharp(data, { raw: { width, height, channels: 4 } }).png().toBuffer();
  if (border.filter((p) => data[p * 4 + 3] < 16).length > border.length / 2) return png();

  const middle = (channel: number) => border.map((p) => data[p * 4 + channel]).sort((a, b) => a - b)[border.length >> 1];
  const [r, g, b] = [middle(0), middle(1), middle(2)];
  const isGround = (p: number) => Math.abs(data[p * 4] - r) <= NEAR && Math.abs(data[p * 4 + 1] - g) <= NEAR && Math.abs(data[p * 4 + 2] - b) <= NEAR;
  if (border.filter(isGround).length < border.length * EVEN) return null;

  const ground = new Uint8Array(total);
  const open = new Int32Array(total);
  let count = 0;
  const visit = (p: number) => { if (!ground[p] && isGround(p)) { ground[p] = 1; open[count++] = p; } };
  border.forEach(visit);
  for (let i = 0; i < count; i++) {
    const p = open[i];
    const x = p % width;
    if (x > 0) visit(p - 1);
    if (x < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < total - width) visit(p + width);
  }
  for (let p = 0; p < total; p++) {
    if (ground[p]) { data[p * 4 + 3] = 0; continue; }
    // Half transparent along the edge, so that no hard fringe remains.
    const x = p % width;
    if ((x > 0 && ground[p - 1]) || (x < width - 1 && ground[p + 1]) || (p >= width && ground[p - width]) || (p < total - width && ground[p + width])) data[p * 4 + 3] = 128;
  }
  return png();
}
