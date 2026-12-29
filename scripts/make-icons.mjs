// Draws the app icons from the logo mark, the icons of the shortcuts, and the pictures of the dialog before the installation.
// Run by hand after a change of OUTFITNOISE.svg or of the pictures in docs/assets/screenshots; the files are committed.
import { mkdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AudioLines, Plus, Shirt } from "lucide-react";
import sharp from "sharp";

const mark = Buffer.from(readFileSync("OUTFITNOISE.svg", "utf8").replace("currentColor", "#ff3b30"));
/** share = width of the mark within the square. Maskable icons keep it inside the safe circle of 80 %. */
async function write(size, share, file) {
  const picture = await sharp(mark, { density: 144 }).resize({ width: Math.round(size * share) }).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 3, background: "#0b0b0b" } }).composite([{ input: picture, gravity: "centre" }]).png().toFile(`public/icons/${file}`);
}
await Promise.all([write(32, 0.94, "icon-32.png"), write(192, 0.8, "icon-192.png"), write(512, 0.8, "icon-512.png"), write(192, 0.62, "maskable-192.png"), write(512, 0.62, "maskable-512.png"), write(180, 0.74, "apple-touch-icon.png")]);
for (const [name, Icon] of Object.entries({ add: Plus, closet: Shirt, rate: AudioLines })) {
  const sign = Buffer.from(renderToStaticMarkup(createElement(Icon, { size: 48, color: "#ff3b30" })));
  const disc = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><circle cx="48" cy="48" r="44" fill="#0b0b0b"/></svg>');
  await sharp(disc).composite([{ input: sign, gravity: "centre" }]).png().toFile(`public/icons/shortcut-${name}.png`);
}
for (const locale of ["en", "de"]) {
  mkdirSync(`public/install/${locale}`, { recursive: true });
  for (const [to, from] of [["today", "today-mobile"], ["closet", "closet-mobile"], ["noise-ai", "noise-ai-mobile"], ["today-wide", "today-desktop"]])
    await sharp(`docs/assets/screenshots/${locale}/${from}.webp`).jpeg({ quality: 80, mozjpeg: true }).toFile(`public/install/${locale}/${to}.jpg`);
}
