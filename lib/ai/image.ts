import "server-only";
import sharp from "sharp";
import type { Crop } from "@/lib/domain/types";
import { cropped } from "@/lib/media/cutout";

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
    const input = await (await cropped(data, crop)).resize(cell, cell, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
    // The wider gap after the first picture separates question and candidates.
    return { input, left: GAP + x * (cell + GAP) + (x ? 2 * GAP : 0), top: GAP + y * (cell + GAP) };
  })));
  const columns = Math.max(...rows.map((row) => row.length));
  return sharp({ create: { width: 3 * GAP + columns * (cell + GAP), height: GAP + rows.length * (cell + GAP), channels: 3, background: "#555555" } })
    .composite(tiles).jpeg({ quality: 85 }).toBuffer();
}

/** Three by five dots per digit. Drawn by hand, because the server image contains no fonts. */
const DIGITS = ["111101101101111", "010110010010111", "111001111100111", "111001111001111", "101101111001001", "111100111001111", "111100111101111", "111001001001001", "111101111101111", "111101111001111"];
const [COLUMNS, ROWS, PICTURE, LABEL, SPACE, DOT] = [5, 4, 240, 36, 12, 6];
export const PER_SHEET = COLUMNS * ROWS;
const numberTag = (n: number) => {
  const digits = [...String(n)].flatMap((digit, at) => [...DIGITS[Number(digit)]].flatMap((on, i) =>
    on === "1" ? [`<rect x="${DOT + at * 4 * DOT + (i % 3) * DOT}" y="${3 + Math.floor(i / 3) * DOT}" width="${DOT}" height="${DOT}"/>`] : []));
  return Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${PICTURE}" height="${LABEL}"><rect width="100%" height="100%"/><g fill="#fff">${digits.join("")}</g></svg>`);
};
/** Pieces of a wardrobe side by side, each below its number, counted on from `first`. Light grey, so that white and black pieces both stand out. */
export async function pieceSheet(pieces: { data: Buffer; crop: Crop | null }[], first: number): Promise<Buffer> {
  const background = "#d4d4d4";
  const tiles = await Promise.all(pieces.map(async ({ data, crop }, i) => {
    const [left, top] = [SPACE + (i % COLUMNS) * (PICTURE + SPACE), SPACE + Math.floor(i / COLUMNS) * (LABEL + PICTURE + SPACE)];
    const input = await (await cropped(data, crop)).resize(PICTURE, PICTURE, { fit: "contain", background }).flatten({ background }).png().toBuffer();
    return [{ input: numberTag(first + i), left, top }, { input, left, top: top + LABEL }];
  }));
  const [columns, rows] = [Math.min(COLUMNS, pieces.length), Math.ceil(pieces.length / COLUMNS)];
  return sharp({ create: { width: SPACE + columns * (PICTURE + SPACE), height: SPACE + rows * (LABEL + PICTURE + SPACE), channels: 3, background: "#ffffff" } })
    .composite(tiles.flat()).jpeg({ quality: 82 }).toBuffer();
}
