// npx tsx demo/contact-sheet.ts: overview of the synthetic garments for a visual check.
import { mkdirSync } from "node:fs";
import sharp from "sharp";
import { renderCutout, renderPhoto } from "./render";
import { createWardrobe } from "./wardrobe";

async function sheet(render: typeof renderCutout, from: number, to: number, file: string, background: string) {
  const items = createWardrobe(1000, 7).slice(from, to);
  const cells = await Promise.all(
    items.map(async (item, i) => ({
      input: await sharp(await render(item)).resize(190, 250, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(),
      left: (i % 8) * 200 + 5,
      top: Math.floor(i / 8) * 260 + 5,
    })),
  );
  await sharp({ create: { width: 1600, height: Math.ceil(items.length / 8) * 260, channels: 3, background } }).composite(cells).jpeg().toFile(file);
}
mkdirSync(".data/demo", { recursive: true });
await sheet(renderCutout, 0, 24, ".data/demo/cutouts.jpg", "#EBE7DF");
await sheet(renderPhoto, 0, 24, ".data/demo/photos.jpg", "#EBE7DF");
await sheet(renderCutout, 24, 72, ".data/demo/more.jpg", "#EBE7DF");
