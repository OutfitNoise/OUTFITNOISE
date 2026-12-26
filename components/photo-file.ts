import { Told } from "@/i18n/said";

/**
 * A picked file is only a reference: the browser reads it from the device again each time. A phone can take the access
 * back or remove a temporary file while the person is still deciding. So the bytes are read once, when the photo is chosen.
 */
export async function holdPhoto(file: Blob): Promise<Blob> {
  if (!(file instanceof File)) return file;
  const bytes = await file.arrayBuffer().catch(() => null);
  if (!bytes) throw new Told({ key: "wardrobe.photo.notLoaded" });
  return new Blob([bytes], { type: file.type });
}

/** Photos that could be read before. If one fails later, the format is not the reason. */
const readable = new WeakSet<Blob>();

/** The upright picture. The caller closes it. */
export async function decodePhoto(file: Blob): Promise<ImageBitmap> {
  const decode = () => createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  let picture = await decode();
  if (!picture && readable.has(file)) {
    // A phone that is short of memory for a moment usually manages it shortly after.
    await new Promise((done) => setTimeout(done, 500));
    picture = await decode();
  }
  if (!picture) throw new Told({ key: readable.has(file) ? "wardrobe.photo.notLoaded" : "wardrobe.photo.unreadable" });
  readable.add(file);
  return picture;
}
