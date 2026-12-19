// Draws the app icons from the logo mark. Run by hand after a change of OUTFITNOISE.svg; the PNG files are committed.
import { readFileSync } from "node:fs";
import sharp from "sharp";

const mark = Buffer.from(readFileSync("OUTFITNOISE.svg", "utf8").replace("currentColor", "#ff3b30"));
/** share = width of the mark within the square. Maskable icons keep it inside the safe circle of 80 %. */
async function write(size, share, file) {
  const picture = await sharp(mark, { density: 144 }).resize({ width: Math.round(size * share) }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: "#0b0b0b" } }).composite([{ input: picture, gravity: "centre" }]).png().toFile(`public/icons/${file}`);
}
await Promise.all([write(32, 0.94, "icon-32.png"), write(192, 0.8, "icon-192.png"), write(512, 0.8, "icon-512.png"), write(192, 0.62, "maskable-192.png"), write(512, 0.62, "maskable-512.png"), write(180, 0.74, "apple-touch-icon.png")]);
