import { mkdirSync, writeFileSync } from "node:fs";
import { createWardrobe } from "../../demo/wardrobe";
import { renderPhoto } from "../../demo/render";
import { stack } from "../../ops/stack.mjs";

export const testStack = () => stack("garderobe-e2e", 3310);

export default async function setup() {
  const s = testStack();
  s.prepare();
  s.down();
  s.up();
  mkdirSync(".data/e2e", { recursive: true });
  const wanted = ["hose-dunkelblau", "pullover-offwhite", "schuhe-schwarz"];
  const wardrobe = createWardrobe(60, 7);
  const shoes = wardrobe.filter((g) => g.category === "shoes" && g.key !== "schuhe-schwarz").slice(0, 2);
  const items = [...wardrobe.filter((g) => wanted.includes(g.key)), ...shoes];
  for (const [i, item] of items.entries()) writeFileSync(`.data/e2e/${["schuhe-schwarz", "pullover-offwhite", "hose-dunkelblau"].includes(item.key) ? item.key : `schuhe-${i}`}.jpg`, await renderPhoto(item));
  writeFileSync(".data/e2e/jacke.jpg", await renderPhoto(wardrobe.find((g) => g.category === "outerwear")!));
  writeFileSync(".data/e2e/kaputt.jpg", "this is no picture");
  return () => { if (!process.env.KEEP_STACK) s.down(); };
}
