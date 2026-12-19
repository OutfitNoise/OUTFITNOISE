// Draws the app icons. Run by hand after a change of the mark; the PNG files are committed.
import sharp from "sharp";
const mark = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" fill="#1f3a6b"/>
  <g transform="translate(256 262) scale(${scale}) translate(-256 -262)" fill="none" stroke="#f5f3ef" stroke-width="30" stroke-linecap="round" stroke-linejoin="round">
  <path d="M214 168a42 42 0 1 1 60 38c-12 6-18 14-18 28v14"/><path d="M256 248 92 350c-22 14-12 44 14 44h300c26 0 36-30 14-44Z"/></g></svg>`;
const write = (size, scale, file) => sharp(Buffer.from(mark(scale))).resize(size, size).png().toFile(`public/icons/${file}`);
await Promise.all([write(192, 1, "icon-192.png"), write(512, 1, "icon-512.png"), write(192, 0.74, "maskable-192.png"), write(512, 0.74, "maskable-512.png"), write(180, 0.9, "apple-touch-icon.png")]);
