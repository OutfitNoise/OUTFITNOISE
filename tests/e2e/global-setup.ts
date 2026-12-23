import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { createWardrobe } from "../../demo/wardrobe";
import { renderPhoto } from "../../demo/render";
import { stack } from "../../ops/stack.mjs";

// Another port is another installation with its own files and reports, so that two jobs can run side by side on one machine.
export const PORT = Number(process.env.E2E_PORT ?? 3310);
const own = PORT === 3310 ? "" : `-${PORT}`;
export const PHOTOS = `.data/e2e${own}`;
export const testStack = () => stack(`garderobe-e2e${own}`, PORT);

export default async function setup() {
  const s = testStack();
  s.prepare();
  s.down();
  s.up();
  mkdirSync(PHOTOS, { recursive: true });
  const wanted = ["hose-dunkelblau", "pullover-offwhite", "schuhe-schwarz"];
  const wardrobe = createWardrobe(60, 7);
  const shoes = wardrobe.filter((g) => g.category === "shoes" && g.key !== "schuhe-schwarz").slice(0, 2);
  const items = [...wardrobe.filter((g) => wanted.includes(g.key)), ...shoes];
  for (const [i, item] of items.entries()) writeFileSync(`${PHOTOS}/${["schuhe-schwarz", "pullover-offwhite", "hose-dunkelblau"].includes(item.key) ? item.key : `schuhe-${i}`}.jpg`, await renderPhoto(item));
  writeFileSync(`${PHOTOS}/jacke.jpg`, await renderPhoto(wardrobe.find((g) => g.category === "outerwear")!));
  // One photo of a whole outfit, laid out where MOCK_SCAN says the garments are.
  const place = async (name: string, left: number, top: number, width: number, height: number) => ({
    input: await sharp(`${PHOTOS}/${name}.jpg`).resize(width, height, { fit: "contain", background: "#d9d4cc" }).toBuffer(), left, top,
  });
  await sharp({ create: { width: 1000, height: 1500, channels: 3, background: "#d9d4cc" } })
    .composite([await place("pullover-offwhite", 200, 75, 600, 525), await place("hose-dunkelblau", 300, 600, 400, 675), await place("schuhe-schwarz", 300, 1290, 400, 160)])
    .jpeg().toFile(`${PHOTOS}/outfit.jpg`);
  writeFileSync(`${PHOTOS}/kaputt.jpg`, "this is no picture");
  return () => { if (!process.env.KEEP_STACK) s.down(); };
}
