// npx tsx demo/preview-pictures.mts: draws the six garments of the theme preview. Drawn for this project, so nobody else has rights in them.
import sharp from "sharp";

const OUT = "public/preview";
const defs = (color: string, weave = "") => `<defs>
  <pattern id="w" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${color}"/>${weave}</pattern>
  <linearGradient id="s" x1="0" y1="0" x2="1" y2=".6"><stop offset="0" stop-color="#fff" stop-opacity=".16"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>
  <filter id="b" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter></defs>`;
/** Fabric, light from the left, outline. */
const part = (d: string, ink: string, tone = 0) => `<path d="${d}" fill="url(#w)"/>${tone ? `<path d="${d}" fill="${tone < 0 ? "#000" : "#fff"}" opacity="${Math.abs(tone)}"/>` : ""}<path d="${d}" fill="url(#s)"/><path d="${d}" fill="none" stroke="${ink}" stroke-width="3" stroke-linejoin="round"/>`;
const line = (d: string, ink: string, width = 2.5, dash = "") => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${width}" stroke-linecap="round"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
const fold = (d: string, width = 14) => `<path d="${d}" fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="round" opacity=".2" filter="url(#b)"/>`;
const mirror = (w: number, svg: string) => `${svg}<g transform="translate(${w} 0) scale(-1 1)">${svg}</g>`;

const black = "#5a5a5e";
const PICTURES: Record<string, { w: number; h: number; svg: string }> = {
  tee: {
    w: 640, h: 700, svg: defs("#1d1d1f") + mirror(640, part("M170 60C110 84 58 150 14 252L104 300C130 268 146 250 158 232Z", black, -0.12))
      + part("M236 34L160 58C140 130 142 220 148 300C152 440 144 570 140 676Q320 696 500 676C496 570 488 440 492 300C498 220 500 130 480 58L404 34Q320 108 236 34Z", black)
      + part("M236 34Q320 118 404 34L390 26Q320 92 250 26Z", black, -0.3) + fold("M210 640C240 520 190 420 176 340") + fold("M430 640C410 520 450 420 468 350")
      // A sound wave as the print.
      + [30, 66, 104, 54, 128, 80, 44, 96, 60, 24].map((h, i) => `<rect x="${222 + i * 20}" y="${330 - h / 2}" width="10" height="${h}" fill="#e9e6de"/>`).join("")
      + `<rect x="222" y="412" width="190" height="7" fill="#e9e6de"/><rect x="222" y="428" width="120" height="7" fill="#e9e6de"/>` + line("M146 652Q320 672 494 652", black, 2, "7 5"),
  },
  cargo: {
    w: 520, h: 1040, svg: defs("#5f6343", '<path d="M0 8L8 0" stroke="#000" stroke-opacity=".09" stroke-width="2"/>')
      + mirror(520, part("M260 50H76C52 160 44 300 48 430C50 640 66 850 74 1026H214C232 760 246 500 260 290Z", "#363a24")
        + part("M34 470H150V640H40Z", "#363a24", 0.05) + part("M28 462H156V506L92 526L28 506Z", "#363a24", 0.1) + line("M74 984H216", "#363a24", 3) + line("M92 62L64 176", "#363a24", 3) + fold("M190 380C160 520 170 700 150 900", 18))
      + part("M78 8Q260 24 442 8L446 56Q260 70 74 56Z", "#363a24", -0.08) + line("M260 62V286M260 210Q296 200 298 64", "#363a24")
      + `<circle cx="266" cy="38" r="9" fill="#2b2d1e"/>` + [120, 196, 324, 400].map((x) => line(`M${x} 10V60`, "#363a24", 8)).join(""),
  },
  sneaker: {
    w: 560, h: 420, svg: defs("#1f1f21")
      + part("M96 24C130 6 214 8 250 30C254 110 276 158 330 186C400 214 484 218 508 258C522 290 520 316 518 330H60C44 250 58 180 78 120C86 86 86 54 96 24Z", black)
      + part("M96 24C130 6 214 8 250 30Q174 58 96 24Z", black, -0.35) + part("M408 214C470 222 502 236 512 268C520 296 520 316 518 330H392C384 286 388 240 408 214Z", "#8a867c", 0.72)
      + `<circle cx="146" cy="136" r="34" fill="#e9e6de"/>` + [128, 142, 156].map((x, i) => `<rect x="${x}" y="${128 - [6, 14, 8][i]}" width="7" height="${[28, 44, 32][i]}" fill="#1f1f21"/>`).join("")
      + [0, 1, 2, 3, 4, 5].map((i) => line(`M${246 + i * 24} ${62 + i * 26 - (i > 3 ? (i - 3) * 8 : 0)}l-40 16`, "#e9e6de", 8)).join("")
      + `<path d="M48 326H526Q540 352 520 388H66Q40 358 48 326Z" fill="#efece4" stroke="#8a867c" stroke-width="3"/><path d="M52 366H526" stroke="#8a867c" stroke-width="3"/><path d="M58 338H520" stroke="#1f1f21" stroke-width="3"/>`,
  },
  beanie: {
    w: 480, h: 420, svg: defs("#232325", '<path d="M0 0l4 4l4-4M0 4l4 4l4-4" stroke="#fff" stroke-opacity=".12" stroke-width="1.6" fill="none"/>')
      + part("M58 290C50 130 130 16 240 16C350 16 430 130 422 290Z", black) + fold("M160 260C160 150 190 80 226 40") + fold("M330 260C330 160 300 90 262 44")
      + part("M36 282Q240 254 444 282L450 392Q240 418 30 392Z", black, 0.05) + Array.from({ length: 27 }, (_, i) => line(`M${46 + i * 15} ${288 - Math.sin(((i + 1) / 28) * Math.PI) * 10}V${394 + Math.sin(((i + 1) / 28) * Math.PI) * 10}`, black, 2)).join("")
      + `<rect x="212" y="316" width="56" height="44" fill="#e9e6de"/>` + [222, 232, 242, 252].map((x, i) => `<rect x="${x}" y="${338 - [8, 14, 6, 11][i]}" width="5" height="${[16, 28, 12, 22][i]}" fill="#232325"/>`).join(""),
  },
  necklace: {
    w: 420, h: 520, svg: ["#5f6369", "#d5d8dc"].map((c, i) => `<path d="M60 20C30 220 110 380 210 400C310 380 390 220 360 20" fill="none" stroke="${c}" stroke-width="${i ? 9 : 14}" stroke-dasharray="${i ? "13 7" : ""}" stroke-linecap="round"/>`).join("")
      + `<circle cx="210" cy="406" r="15" fill="none" stroke="#5f6369" stroke-width="7"/><path d="M178 424H242V506H178Z" fill="#c3c7cc" stroke="#5f6369" stroke-width="5"/><path d="M186 432H214V498H186Z" fill="#fff" opacity=".5"/>`,
  },
  jacket: {
    w: 760, h: 760, svg: defs("#45484d", '<path d="M0 8L8 0" stroke="#fff" stroke-opacity=".14" stroke-width="1.6"/>')
      + mirror(760, part("M214 62C130 84 98 200 26 610L126 640C170 480 190 380 214 300Z", "#24262a", -0.08) + part("M22 606L130 636L124 684L14 652Z", "#24262a", 0.05))
      + part("M290 36L208 60C184 130 190 240 196 330L206 720Q380 738 554 720L564 330C570 240 576 130 552 60L470 36Z", "#24262a")
      + mirror(760, part("M236 250H346V350L291 374L236 350Z", "#24262a", 0.04) + part("M230 242H352V280L291 300L230 280Z", "#24262a", 0.1) + `<circle cx="291" cy="284" r="7" fill="#c69a5a"/>` + line("M250 382L238 672M334 382L342 672", "#c69a5a", 2, "8 5") + line("M200 226Q290 238 372 226", "#c69a5a", 2, "8 5"))
      + part("M204 676Q380 694 556 676L556 726Q380 744 204 726Z", "#24262a", 0.06) + line("M362 90V728M398 90V728", "#24262a") + [150, 260, 370, 480, 590, 706].map((y) => `<circle cx="380" cy="${y}" r="9" fill="#c69a5a" stroke="#5b431f" stroke-width="2"/>`).join("")
      + part("M300 30Q380 60 460 30Q380 2 300 30Z", "#24262a", -0.4) + mirror(760, part("M300 18L376 92L296 146L238 52Z", "#24262a", 0.08)),
  },
};
for (const [name, { w, h, svg }] of Object.entries(PICTURES)) {
  const info = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`)).resize({ width: Math.round(w * 0.6) }).webp({ quality: 82, alphaQuality: 90 }).toFile(`${OUT}/${name}.webp`);
  console.log(name, info.width, info.height, info.size);
}
