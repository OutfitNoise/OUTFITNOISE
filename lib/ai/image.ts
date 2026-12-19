import "server-only";
import sharp from "sharp";

const MAX_EDGE = 1024;

/** What a provider gets to see: small, upright, without metadata. JPEG because some local servers cannot read WebP. */
export const prepareImage = (image: Buffer): Promise<Buffer> =>
  sharp(image)
    .rotate()
    .resize(MAX_EDGE, MAX_EDGE, { fit: "inside", withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 85 })
    .toBuffer();

/** A plain red square. Its colour can only be named by a model that really receives the picture. */
export const probeImage = (): Promise<Buffer> =>
  sharp({ create: { width: 64, height: 64, channels: 3, background: "#e01010" } }).jpeg().toBuffer();
