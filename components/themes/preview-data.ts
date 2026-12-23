import type { PieceView } from "@/lib/server/day-view";

/** Drawn by demo/preview-pictures.mts. The same six garments for every theme, so that only the look differs. Nothing here is anybody's data. */
const piece = <Id extends string>(id: Id, slot: PieceView["slot"], category: PieceView["category"], width: number, height: number) =>
  ({ id, slot, category, src: `/preview/${id}.webp`, aspect: width / height, colorHex: null, brand: null, detail: null, mediaId: null, cutout: true, crop: null, long: false }) as const;
export const DEMO = [
  piece("tee", "top", "top", 384, 420),
  piece("cargo", "bottom", "pants", 312, 624),
  piece("sneaker", "shoes", "shoes", 336, 252),
  piece("beanie", "accessory", "accessory", 288, 252),
  piece("necklace", "accessory", "accessory", 252, 312),
  piece("jacket", "outer", "outerwear", 456, 456),
] as const;
export type DemoId = (typeof DEMO)[number]["id"];
/** Three looks out of the same garments. */
export const DEMO_LOOKS: readonly (readonly DemoId[])[] = [["tee", "cargo", "sneaker", "beanie"], ["jacket", "tee", "cargo", "sneaker"], ["tee", "cargo", "sneaker", "necklace"]];
export const PREVIEW_SCREENS = ["today", "closet", "rating", "noise", "profile"] as const;
export type PreviewScreen = (typeof PREVIEW_SCREENS)[number];
