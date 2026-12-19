// Draws the synthetic garments. No real photos are involved; the messy backgrounds imitate quick phone pictures.
import sharp from "sharp";
import { KIND_CM, type DemoItem, type Kind, type PhotoParams } from "./wardrobe";

const UNIT = 10; // drawing units per centimetre
const mix = (hex: string, other: string, t: number) =>
  `#${[1, 3, 5]
    .map((o) => Math.round(parseInt(hex.slice(o, o + 2), 16) * (1 - t) + parseInt(other.slice(o, o + 2), 16) * t).toString(16).padStart(2, "0"))
    .join("")}`;
const luma = (hex: string) =>
  (0.3 * parseInt(hex.slice(1, 3), 16) + 0.59 * parseInt(hex.slice(3, 5), 16) + 0.11 * parseInt(hex.slice(5, 7), 16)) / 255;

/** Collects the parts of one garment; every part gets the same fabric, light and outline. */
class Pen {
  out = "";
  readonly ink: string;
  constructor(private readonly p: PhotoParams) {
    this.ink = luma(p.color) < 0.22 ? mix(p.color, "#ffffff", 0.28) : mix(p.color, "#000000", 0.45);
  }
  has = (flag: string) => this.p.flags.includes(flag);
  /** tone < 0 darker, > 0 lighter. */
  part(d: string, tone = 0, fill = "url(#fabric)") {
    this.out += `<path d="${d}" fill="${fill}"/>`;
    if (tone) this.out += `<path d="${d}" fill="${tone < 0 ? "#000" : "#fff"}" opacity="${Math.abs(tone)}"/>`;
    this.out += `<path d="${d}" fill="url(#shade)"/><path d="${d}" fill="none" stroke="${this.ink}" stroke-width="2.6" stroke-linejoin="round" opacity=".75"/>`;
    return this;
  }
  line(d: string, width = 2.4, opacity = 0.6, dash = "") {
    this.out += `<path d="${d}" fill="none" stroke="${this.ink}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}"${dash ? ` stroke-dasharray="${dash}"` : ""}/>`;
    return this;
  }
  stitch(d: string) {
    return this.line(d, 1.8, 0.5, "7 5");
  }
  fold(d: string, width = 14) {
    this.out += `<path d="${d}" fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="round" opacity=".13" filter="url(#soft)"/>`;
    return this;
  }
  dot(x: number, y: number, r: number, fill = this.ink) {
    this.out += `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="#000" stroke-opacity=".25"/>`;
    return this;
  }
  ribs(x0: number, x1: number, y0: number, y1: number, step = 9) {
    let d = "";
    for (let x = x0 + step; x < x1; x += step) d += `M${x} ${y0}V${y1}`;
    return this.line(d, 2, 0.35);
  }
  raw(svg: string) {
    this.out += svg;
    return this;
  }
}

type Draw = (pen: Pen, w: number, h: number) => void;
/** Mirrors an x coordinate list around the centre: m(-185) and m(185). */
const both = (draw: (s: 1 | -1) => void) => ([-1, 1] as const).forEach(draw);

function sleeves(pen: Pen, c: number, opts: { long: boolean; cuff: number; wide?: number; tone?: number; end?: number }) {
  const wide = opts.wide ?? 0;
  both((s) => {
    const x = (v: number) => c + s * v;
    if (opts.long) {
      const end = opts.end ?? 560;
      pen.part(`M${x(150)} 42C${x(235 + wide)} 62 ${x(268 + wide)} 190 ${x(c - 8)} ${end - 18}L${x(c - 84 - wide * 0.4)} ${end}C${x(232)} 400 ${x(205)} 320 ${x(178)} 236Z`, opts.tone ?? -0.05);
      pen.fold(`M${x(228)} 200C${x(258)} 300 ${x(270)} 380 ${x(296)} ${end - 70}`);
      if (opts.cuff) {
        const t = opts.cuff;
        pen.line(`M${x(c - 14)} ${end - 18 - t}L${x(c - 90 - wide * 0.4)} ${end - t}`, 2.6, 0.7);
      }
    } else {
      pen.part(`M${x(150)} 42C${x(215)} 60 ${x(262)} 130 ${x(c - 6)} 236L${x(c - 88)} 288C${x(212)} 262 ${x(196)} 250 ${x(178)} 226Z`, opts.tone ?? -0.05);
      pen.stitch(`M${x(c - 12)} 222L${x(c - 94)} 274`);
    }
  });
}

const body = (c: number, h: number, hem = 182, neck = 78) =>
  `M${c - neck} 28L${c - 168} 48C${c - 186} 110 ${c - 190} 180 ${c - 184} 240C${c - 178} 360 ${c - hem - 2} ${h - 160} ${c - hem} ${h - 8}Q${c} ${h + 4} ${c + hem} ${h - 8}C${c + hem + 2} ${h - 160} ${c + 178} 360 ${c + 184} 240C${c + 190} 180 ${c + 186} 110 ${c + 168} 48L${c + neck} 28Q${c} 62 ${c - neck} 28Z`;
const bodyFolds = (pen: Pen, c: number, h: number) =>
  pen.fold(`M${c - 110} ${h - 120}C${c - 80} ${h - 260} ${c - 120} 330 ${c - 150} 270`).fold(`M${c + 96} ${h - 90}C${c + 70} ${h - 230} ${c + 112} 340 ${c + 146} 280`);

function knit(pen: Pen, w: number, h: number, neck: "crew" | "roll") {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 46, end: Math.min(h - 60, 600) });
  pen.part(body(c, h));
  bodyFolds(pen, c, h);
  if (neck === "crew") {
    pen.part(`M${c - 82} 24Q${c} 98 ${c + 82} 24L${c + 62} 14Q${c} 66 ${c - 62} 14Z`, -0.1);
  } else {
    pen.part(`M${c - 74} 34C${c - 70} 6 ${c - 66} -30 ${c - 58} -48Q${c} -60 ${c + 58} -48C${c + 66} -30 ${c + 70} 6 ${c + 74} 34Q${c} 74 ${c - 74} 34Z`, 0.04);
    pen.line(`M${c - 66} -8Q${c} 18 ${c + 66} -8`, 2.4, 0.6).ribs(c - 56, c + 56, -44, 40, 10);
  }
  if (!pen.has("smooth-hem")) pen.line(`M${c - 182} ${h - 56}Q${c} ${h - 46} ${c + 182} ${h - 56}`).ribs(c - 178, c + 178, h - 52, h - 8);
  if (pen.has("cable")) {
    for (const x of [-92, 0, 92]) {
      let d = "";
      for (let y = 130; y < h - 90; y += 44) d += `M${c + x - 14} ${y}C${c + x + 18} ${y + 14} ${c + x - 18} ${y + 30} ${c + x + 14} ${y + 44}M${c + x + 14} ${y}C${c + x - 18} ${y + 14} ${c + x + 18} ${y + 30} ${c + x - 14} ${y + 44}`;
      pen.line(d, 4, 0.5);
    }
  }
  if (pen.has("raglan")) pen.line(`M${c - 74} 34L${c - 182} 236M${c + 74} 34L${c + 182} 236`, 3, 0.6);
  if (pen.has("slits")) pen.line(`M${c - 180} ${h - 96}V${h - 10}M${c + 180} ${h - 96}V${h - 10}`, 5, 0.9);
  if (pen.has("patches")) both((s) => pen.raw(`<ellipse cx="${c + s * 268}" cy="350" rx="26" ry="50" transform="rotate(${s * -12} ${c + s * 268} 350)" fill="#6b4a30" opacity=".85"/>`));
}

const shirt: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 54, end: 590 });
  pen.part(`M${c - 70} 30L${c - 168} 48C${c - 186} 110 ${c - 190} 180 ${c - 182} 240C${c - 172} 360 ${c - 176} ${h - 200} ${c - 176} ${h - 70}Q${c - 120} ${h - 6} ${c - 40} ${h - 4}H${c + 40}Q${c + 120} ${h - 6} ${c + 176} ${h - 70}C${c + 176} ${h - 200} ${c + 172} 360 ${c + 182} 240C${c + 190} 180 ${c + 186} 110 ${c + 168} 48L${c + 70} 30Z`);
  bodyFolds(pen, c, h);
  pen.line(`M${c - 15} 70V${h - 5}M${c + 15} 70V${h - 5}`, 1.8, 0.45);
  if (!pen.has("hidden-placket")) for (let y = 120; y < h - 60; y += 92) pen.dot(c, y, 6.5, "#f4f1ea");
  if (pen.has("pocket")) pen.line(`M${c + 62} 210H${c + 138}V290L${c + 100} 306L${c + 62} 290Z`);
  pen.part(`M${c - 70} 22Q${c} 50 ${c + 70} 22Q${c} -6 ${c - 70} 22Z`, -0.22);
  both((s) => pen.part(`M${c + s * 72} 16L${c + s * 2} 66L${c + s * 52} 122L${c + s * 104} 48Z`, 0.06));
};

const tee: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: pen.has("long"), cuff: 14, end: 560 });
  pen.part(body(c, h, 180));
  bodyFolds(pen, c, h);
  pen.part(`M${c - 82} 25Q${c} 104 ${c + 82} 25L${c + 70} 18Q${c} 84 ${c - 70} 18Z`, -0.07).stitch(`M${c - 180} ${h - 26}Q${c} ${h - 16} ${c + 180} ${h - 26}`);
  if (pen.has("pocket")) pen.line(`M${c + 58} 200H${c + 130}V274L${c + 94} 288L${c + 58} 274Z`);
};

const blouse: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 34, wide: 14, end: 560 });
  pen.part(`M${c - 74} 26L${c - 168} 48C${c - 186} 110 ${c - 190} 180 ${c - 180} 240C${c - 166} 360 ${c - 194} ${h - 150} ${c - 200} ${h - 12}Q${c - 100} ${h + 10} ${c} ${h - 8}Q${c + 100} ${h + 10} ${c + 200} ${h - 12}C${c + 194} ${h - 150} ${c + 166} 360 ${c + 180} 240C${c + 190} 180 ${c + 186} 110 ${c + 168} 48L${c + 74} 26L${c} 170Z`);
  bodyFolds(pen, c, h);
  pen.line(`M${c - 74} 26L${c} 170L${c + 74} 26`, 5, 0.5).line(`M${c} 170V${h - 10}`, 1.8, 0.4).fold(`M${c - 30} ${h - 30}V300`).fold(`M${c + 40} ${h - 30}V320`);
};

const cardigan: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 46, end: 600 });
  pen.part(body(c, h));
  bodyFolds(pen, c, h);
  pen.part(`M${c - 80} 26C${c - 60} 150 ${c - 26} 230 ${c - 12} 280V${h - 6}H${c + 18}V280C${c + 30} 230 ${c + 62} 150 ${c + 80} 26L${c + 56} 22C${c + 46} 130 ${c + 12} 210 ${c + 2} 250C${c - 8} 210 ${c - 44} 130 ${c - 56} 22Z`, -0.08);
  pen.part(`M${c - 56} 22Q${c} 46 ${c + 56} 22C${c + 46} 130 ${c + 12} 210 ${c + 2} 250C${c - 8} 210 ${c - 44} 130 ${c - 56} 22Z`, -0.34);
  pen.line(`M${c - 182} ${h - 56}Q${c} ${h - 46} ${c + 182} ${h - 56}`).ribs(c - 178, c + 178, h - 52, h - 8);
  for (let y = 310; y < h - 30; y += 78) pen.dot(c + 3, y, 9, "#5a4636");
  if (pen.has("pockets")) both((s) => pen.line(`M${c + s * 56} ${h - 220}H${c + s * 146}V${h - 90}H${c + s * 56}Z`));
};

function trousers(pen: Pen, w: number, h: number, legHem: number, denim: boolean) {
  const c = w / 2;
  const waist = w * 0.36;
  const hip = w * 0.47;
  both((s) =>
    pen.part(`M${c} 46H${c + s * waist}C${c + s * (hip - 8)} 130 ${c + s * hip} 190 ${c + s * hip} 270C${c + s * hip} ${h * 0.5} ${c + s * (w * 0.46)} ${h * 0.75} ${c + s * (w * 0.06 + legHem)} ${h - 6}L${c + s * w * 0.06} ${h}C${c + s * w * 0.07} ${h * 0.7} ${c + s * 14} ${h * 0.45} ${c} 300Z`, s < 0 ? -0.04 : 0),
  );
  pen.part(`M${c - waist} 4Q${c} 16 ${c + waist} 4L${c + waist + 4} 50Q${c} 62 ${c - waist - 4} 50Z`, -0.05);
  pen.line(`M${c} 58V230`, 2.4).line(`M${c} 170Q${c + 34} 200 ${c + 32} 58`, 1.8, 0.5);
  both((s) => pen.line(`M${c + s * waist * 0.62} 56L${c + s * (hip - 8)} 150`, 2.8));
  if (denim) {
    both((s) => pen.stitch(`M${c + s * (hip - 12)} 190C${c + s * (hip - 12)} ${h * 0.5} ${c + s * w * 0.43} ${h * 0.75} ${c + s * (w * 0.05 + legHem - 6)} ${h - 20}`));
    pen.dot(c + 6, 32, 8, "#b98a4a");
  } else both((s) => pen.line(`M${c + s * w * 0.24} ${pen.has("pleats") ? 60 : 150}C${c + s * w * 0.26} ${h * 0.5} ${c + s * w * 0.24} ${h * 0.8} ${c + s * (w * 0.06 + legHem / 2)} ${h - 8}`, 2.2, 0.5));
  if (pen.has("pleats")) both((s) => pen.line(`M${c + s * w * 0.16} 58V150`, 2.2, 0.55));
  if (pen.has("belt-loops")) for (const x of [-0.28, -0.12, 0.12, 0.28]) pen.line(`M${c + x * w} 4V56`, 7, 0.55);
  if (pen.has("cuffs")) both((s) => pen.line(`M${c + s * w * 0.06} ${h - 44}L${c + s * (w * 0.07 + legHem)} ${h - 50}`, 3, 0.7));
  if (pen.has("faded")) both((s) => pen.raw(`<ellipse cx="${c + s * w * 0.25}" cy="${h * 0.36}" rx="${w * 0.11}" ry="${h * 0.18}" fill="#fff" opacity=".2" filter="url(#soft)"/>`));
  both((s) => pen.fold(`M${c + s * 30} 330C${c + s * 60} 420 ${c + s * 40} 560 ${c + s * 52} 700`, 18).fold(`M${c + s * (hip - 40)} 250L${c + s * 40} 300`, 12));
}

function skirt(pen: Pen, w: number, h: number, flare: number) {
  const c = w / 2;
  pen.part(`M${c - w * 0.32} 40C${c - w * 0.42} 160 ${c - w * flare} ${h - 120} ${c - w * flare} ${h - 16}Q${c} ${h + 14} ${c + w * flare} ${h - 16}C${c + w * flare} ${h - 120} ${c + w * 0.42} 160 ${c + w * 0.32} 40Z`);
  pen.part(`M${c - w * 0.31} 4Q${c} 14 ${c + w * 0.31} 4L${c + w * 0.325} 44Q${c} 56 ${c - w * 0.325} 44Z`, -0.08);
  for (const x of [-0.26, -0.08, 0.11, 0.28]) pen.fold(`M${c + x * w} ${h - 24}C${c + x * w * 0.9} ${h * 0.6} ${c + x * w * 0.8} ${h * 0.3} ${c + x * w * 0.7} 90`, 20);
}

const dress: Draw = (pen, w, h) => {
  const c = w / 2;
  both((s) => pen.part(`M${c + s * 120} 40C${c + s * 190} 60 ${c + s * 232} 130 ${c + s * 262} 236L${c + s * 176} 270C${c + s * 168} 240 ${c + s * 158} 220 ${c + s * 148} 200Z`, -0.05));
  pen.part(`M${c - 70} 26L${c - 134} 44C${c - 156} 120 ${c - 150} 200 ${c - 146} 250C${c - 140} 320 ${c - 126} 360 ${c - 124} 410C${c - 180} 600 ${c - 250} 860 ${c - 282} ${h - 18}Q${c} ${h + 22} ${c + 282} ${h - 18}C${c + 250} 860 ${c + 180} 600 ${c + 124} 410C${c + 126} 360 ${c + 140} 320 ${c + 146} 250C${c + 150} 200 ${c + 156} 120 ${c + 134} 44L${c + 70} 26Q${c} 132 ${c - 70} 26Z`);
  pen.line(`M${c - 124} 408Q${c} 424 ${c + 124} 408`, 4, 0.6);
  for (const x of [-190, -95, 10, 105, 195]) pen.fold(`M${c + x} ${h - 30}C${c + x * 0.8} 800 ${c + x * 0.5} 600 ${c + x * 0.4} 450`, 22);
};

function jacketFront(pen: Pen, c: number, h: number, hem: number) {
  pen.part(`M${c - 84} 24L${c - 176} 48C${c - 196} 120 ${c - 200} 190 ${c - 192} 250C${c - 184} 380 ${c - hem} ${h - 180} ${c - hem} ${h - 8}Q${c} ${h + 4} ${c + hem} ${h - 8}C${c + hem} ${h - 180} ${c + 184} 380 ${c + 192} 250C${c + 200} 190 ${c + 196} 120 ${c + 176} 48L${c + 84} 24Z`);
  bodyFolds(pen, c, h);
}

const raincoat: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 40, wide: 18, end: 600 });
  jacketFront(pen, c, h, 196);
  pen.part(`M${c - 120} 70C${c - 150} -30 ${c - 70} -86 ${c} -86C${c + 70} -86 ${c + 150} -30 ${c + 120} 70Q${c} 130 ${c - 120} 70Z`, 0.05);
  pen.part(`M${c - 78} 66C${c - 92} 0 ${c - 48} -44 ${c} -44C${c + 48} -44 ${c + 92} 0 ${c + 78} 66Q${c} 104 ${c - 78} 66Z`, -0.36);
  pen.line(`M${c} 98V${h - 6}`, 7, 0.8).line(`M${c - 30} 92V${h - 6}M${c + 30} 92V${h - 6}`, 1.8, 0.4).stitch(`M${c - 194} ${h - 34}Q${c} ${h - 22} ${c + 194} ${h - 34}`);
  both((s) => pen.line(`M${c + s * 70} ${h - 230}L${c + s * 150} ${h - 190}`, 6, 0.7).raw(`<path d="M${c + s * 40} 92V210" stroke="#d9d4c6" stroke-width="5" stroke-linecap="round"/>`));
};

function lapels(pen: Pen, c: number, low: number) {
  pen.part(`M${c - 62} 18Q${c} 40 ${c + 62} 18L${c} ${low}Z`, -0.38);
  both((s) => pen.part(`M${c + s * 66} 12C${c + s * 96} 40 ${c + s * 112} 80 ${c + s * 118} 128L${c + s * 84} 138L${c + s * 104} 166C${c + s * 76} ${low * 0.66} ${c + s * 30} ${low * 0.86} ${c} ${low}C${c + s * 12} ${low * 0.6} ${c + s * 40} 120 ${c + s * 66} 12Z`, 0.05));
}

const blazer: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 0, end: 640 });
  jacketFront(pen, c, h, 186);
  lapels(pen, c, 390);
  pen.line(`M${c} 390C${c + 2} 520 ${c + 4} 600 ${c + 30} ${h - 4}`, 3, 0.8).dot(c + 18, 420, 10).dot(c + 22, 510, 10);
  both((s) => pen.line(`M${c + s * 66} ${h - 250}L${c + s * 160} ${h - 258}V${h - 226}L${c + s * 66} ${h - 218}Z`, 2.6, 0.7));
  pen.line(`M${c + 74} 232L${c + 138} 222`, 5, 0.6);
};

const coat: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 0, end: 640, wide: 12 });
  jacketFront(pen, c, h, 232);
  lapels(pen, c, 350);
  pen.line(`M${c} 350V${h - 2}`, 3.4, 0.8);
  if (!pen.has("hidden-placket")) for (const y of [390, 520, 650]) pen.dot(c + 22, y, 12);
  if (pen.has("double-breasted")) for (const y of [390, 520, 650]) pen.dot(c - 46, y, 12);
  if (pen.has("belted")) pen.part(`M${c - 190} 500Q${c} 520 ${c + 190} 500V548Q${c} 568 ${c - 190} 548Z`, -0.08);
  both((s) => pen.line(`M${c + s * 80} 600L${c + s * 178} 640`, 6, 0.65).fold(`M${c + s * 120} ${h - 40}C${c + s * 110} 900 ${c + s * 90} 800 ${c + s * 100} 700`, 22));
};

const fieldJacket: Draw = (pen, w, h) => {
  const c = w / 2;
  sleeves(pen, c, { long: true, cuff: 46, wide: 16, end: 640 });
  jacketFront(pen, c, h, 194);
  pen.line(`M${c - 20} 60V${h - 6}M${c + 20} 60V${h - 6}`, 2.4, 0.6).line(`M${c - 186} 470Q${c} 486 ${c + 186} 470`, 3, 0.5);
  for (const y of [150, 300, 450, 600]) pen.dot(c, y, 8, "#b9a36a");
  both((s) => {
    pen.part(`M${c + s * 50} 200H${c + s * 152}V320H${c + s * 50}Z`, 0.03).part(`M${c + s * 46} 196H${c + s * 156}V228L${c + s * 101} 250L${c + s * 46} 228Z`, 0.07);
    pen.part(`M${c + s * 44} 530H${c + s * 168}V690H${c + s * 44}Z`, 0.03).part(`M${c + s * 40} 526H${c + s * 172}V562L${c + s * 106} 586L${c + s * 40} 562Z`, 0.07);
  });
  pen.part(`M${c - 70} 18Q${c} 36 ${c + 70} 18Q${c} -4 ${c - 70} 18Z`, -0.3);
  both((s) => pen.part(`M${c + s * 70} 8L${c + s * 4} 64L${c + s * 70} 118L${c + s * 118} 44Z`, 0.06));
};

/** Two shoes in side view, the far one shifted up and back. */
function pair(pen: Pen, h: number, shoe: (pen: Pen) => void) {
  pen.raw(`<g transform="translate(58 -34) scale(.93)">`);
  shoe(pen);
  pen.raw(`<path d="M0 0H420V${h + 10}H0Z" fill="none"/></g><g transform="translate(0 14)">`);
  shoe(pen);
  pen.raw("</g>");
}

const sneaker: Draw = (pen, _w, h) =>
  pair(pen, h, (p) => {
    const sole = p.has("chunky") ? 40 : 28;
    p.part(`M20 138C14 100 20 66 34 46Q60 58 96 40C130 26 150 40 168 52C210 82 262 92 310 98C350 104 366 120 366 140Z`);
    p.part(`M34 46Q60 58 96 40C112 33 126 33 138 37C130 60 96 74 38 66Z`, -0.3);
    p.part(`M262 94C320 96 362 104 366 140H250C248 120 250 104 262 94Z`, p.has("toe-cap") ? 0.5 : 0.08);
    if (p.has("stripe")) p.raw(`<path d="M120 136C150 110 190 100 226 104L206 136Z" fill="#2a3b5c" opacity=".85"/>`);
    p.raw(`<path d="M12 136H368Q380 ${136 + sole / 2} 366 ${136 + sole}H24Q8 ${136 + sole / 2} 12 136Z" fill="#f2efe8" stroke="#8b877e" stroke-width="2.4"/><path d="M16 ${130 + sole}H370" stroke="#b9b4a8" stroke-width="3"/>`);
    for (let i = 0; i < 5; i++) p.raw(`<path d="M${150 + i * 23} ${50 + i * 9}l-14 22" stroke="#f7f5ef" stroke-width="7" stroke-linecap="round"/>`);
    p.stitch("M40 80C70 92 100 90 124 70");
  });

const chelsea: Draw = (pen, _w, h) =>
  pair(pen, h, (p) => {
    p.part("M44 12Q100 -4 152 8C156 70 170 102 214 120C270 138 330 146 344 190H36C24 130 34 70 44 12Z");
    p.raw(`<path d="M84 4Q104 0 124 4C128 60 124 96 104 122C82 96 80 60 84 4Z" fill="#1c1a19" opacity=".85"/>`);
    p.line("M86 30H124M86 48H125M85 66H124M86 84H120", 2, 0.5).line("M214 120C196 140 190 164 190 190", 2, 0.4);
    p.raw(`<path d="M30 188H348Q354 200 346 212H118V222H34Q28 204 30 188Z" fill="#2b2522" stroke="#000" stroke-opacity=".4"/>`);
  });

const dressShoe: Draw = (pen, _w, h) =>
  pair(pen, h, (p) => {
    p.part("M26 108C18 76 24 46 36 26Q70 42 116 16C140 22 156 40 186 56C240 78 330 70 366 112Z");
    p.part("M36 26Q70 42 116 16C126 18 132 22 138 27C118 52 76 62 32 52Z", -0.4);
    p.line("M116 16C150 50 168 78 168 110M168 76C200 92 206 100 208 110", 2.6, 0.7);
    if (p.has("cap-toe")) p.line("M286 72C276 88 276 100 280 112", 3, 0.8);
    if (p.has("brogue")) p.line("M286 72C262 84 262 98 268 112M180 62C210 92 236 84 262 82", 5, 0.8, "1 9");
    for (let i = 0; i < 4; i++) p.line(`M${132 + i * 15} ${34 + i * 10}l-16 16`, 5, 0.9);
    p.raw(`<path d="M22 106H368Q374 114 364 120H112V136H28Q20 120 22 106Z" fill="#231d19"/>`);
  });

const bag: Draw = (pen, w, h) => {
  const c = w / 2;
  pen.raw(`<path d="M${c - 96} 70C${c - 90} -70 ${c + 90} -70 ${c + 96} 70" fill="none" stroke="${pen.ink}" stroke-width="17"/><path d="M${c - 96} 70C${c - 90} -70 ${c + 90} -70 ${c + 96} 70" fill="none" stroke="url(#fabric)" stroke-width="11"/>`);
  pen.part(`M26 52H${w - 26}Q${w - 12} 52 ${w - 10} 70L${w - 2} ${h - 24}Q${w - 2} ${h} ${w - 28} ${h}H28Q2 ${h} 2 ${h - 24}L10 70Q12 52 26 52Z`);
  pen.part(`M14 54H${w - 14}L${w - 26} 170Q${c} 206 26 170Z`, 0.05).stitch(`M24 66L36 162Q${c} 194 ${w - 36} 162L${w - 24} 66`);
  pen.raw(`<rect x="${c - 18}" y="170" width="36" height="30" rx="5" fill="#b79a57" stroke="#000" stroke-opacity=".3"/>`);
};

const scarf: Draw = (pen, w, h) => {
  pen.part(`M26 60C70 20 180 14 ${w - 24} 50L${w - 10} ${h * 0.62}C${w - 60} ${h * 0.6} ${w - 90} ${h * 0.6} ${w * 0.56} ${h * 0.62}Z`, -0.12);
  pen.part(`M20 66C60 30 130 26 170 60L${w * 0.62} ${h - 46}C${w * 0.5} ${h - 36} 60 ${h - 40} 30 ${h - 46}Z`);
  let fringe = "";
  for (let x = 34; x < w * 0.62; x += 11) fringe += `M${x} ${h - 42}v34`;
  pen.line(fringe, 4, 0.8).fold(`M80 120C96 400 70 800 90 ${h - 90}`, 18);
};

const belt: Draw = (pen) => {
  const metal = pen.has("gold") ? "#c4a052" : "#b9bcc0";
  const t = pen.has("narrow") ? 26 : 38;
  // A rolled belt reads better than a 100 cm line.
  pen.raw(`<g fill="none" stroke-linecap="round"><path d="M330 330A170 170 0 1 1 500 160" stroke="${pen.ink}" stroke-width="${t + 5}"/><path d="M330 330A170 170 0 1 1 500 160" stroke="url(#fabric)" stroke-width="${t}"/><path d="M330 270A110 110 0 1 1 440 160V330" stroke="${pen.ink}" stroke-width="${t + 5}"/><path d="M330 270A110 110 0 1 1 440 160V330" stroke="url(#fabric)" stroke-width="${t}"/></g>`);
  pen.raw(`<rect x="408" y="306" width="64" height="56" rx="8" fill="none" stroke="${metal}" stroke-width="10"/><path d="M440 306V350" stroke="${metal}" stroke-width="8"/>`);
};

const DRAW: Record<Kind, Draw> = {
  tshirt: tee, hemd: shirt, bluse: blouse, rundhals: (p, w, h) => knit(p, w, h, "crew"), rollkragen: (p, w, h) => knit(p, w, h, "roll"), cardigan,
  hose: (p, w, h) => trousers(p, w, h, 120, false), jeans: (p, w, h) => trousers(p, w, h, 112, true), "weite-hose": (p, w, h) => trousers(p, w, h, 220, false),
  "rock-kurz": (p, w, h) => skirt(p, w, h, 0.46), "rock-lang": (p, w, h) => skirt(p, w, h, 0.5), kleid: dress,
  regenjacke: raincoat, mantel: coat, blazer, feldjacke: fieldJacket, sneaker, chelsea, lederschuh: dressShoe, tasche: bag, schal: scarf, guertel: belt,
};
const SIZE: Record<Kind, { w: number; h: number }> = Object.fromEntries(
  Object.entries(KIND_CM).map(([k, v]) => [k, k === "guertel" ? { w: 660, h: 370 } : { w: v.w * UNIT, h: v.h * UNIT }]),
) as Record<Kind, { w: number; h: number }>;
const PAD = 100;

function fabric(p: PhotoParams): string {
  const s = p.patternScale;
  const c2 = p.color2 ?? mix(p.color, "#ffffff", 0.5);
  const base = `<rect width="400" height="400" fill="${p.color}"/>`;
  const dark = luma(p.color) < 0.22;
  const thread = dark ? "#fff" : "#000";
  const weave: Record<string, string> = {
    strick: `<path d="M0 0l4 5l4-5M0 7l4 5l4-5" stroke="${thread}" stroke-opacity="${dark ? 0.1 : 0.12}" stroke-width="1.6" fill="none"/>`,
    wolle: `<path d="M0 8L8 0" stroke="${thread}" stroke-opacity=".08" stroke-width="2"/>`,
    denim: `<path d="M0 8L8 0" stroke="#fff" stroke-opacity=".17" stroke-width="1.6"/>`,
    cord: `<path d="M2 0V8" stroke="#000" stroke-opacity=".2" stroke-width="3"/>`,
    leinen: `<path d="M0 3H8M3 0V8" stroke="${thread}" stroke-opacity=".08"/>`,
  };
  let print = "";
  if (p.pattern === "Streifen") print = `<rect width="${12 * s}" height="60" fill="${c2}"/>`;
  if (p.pattern === "Karo") print = `<rect width="24" height="60" fill="${c2}" opacity=".5"/><rect width="60" height="24" fill="${c2}" opacity=".5"/><path d="M42 0V60M0 42H60" stroke="${p.color3 ?? c2}" stroke-width="3" opacity=".7"/>`;
  if (p.pattern === "Blumen") {
    const flower = (x: number, y: number, r: number) =>
      [0, 72, 144, 216, 288].map((a) => `<ellipse cx="${x}" cy="${y - r}" rx="${r * 0.62}" ry="${r}" fill="${c2}" transform="rotate(${a} ${x} ${y})"/>`).join("") + `<circle cx="${x}" cy="${y}" r="${r * 0.5}" fill="${p.color3 ?? "#d9b24c"}"/>`;
    print = flower(17, 20, 8) + flower(45, 46, 6);
  }
  const cell = p.pattern === "Streifen" ? 30 * s : 60;
  return `
    <pattern id="weave" width="8" height="14" patternUnits="userSpaceOnUse">${weave[p.texture] ?? ""}</pattern>
    <pattern id="print" width="${cell}" height="60" patternUnits="userSpaceOnUse" patternTransform="rotate(${p.patternAngle}) scale(${p.pattern === "Streifen" ? 1 : s})">${print}</pattern>
    <pattern id="fabric" width="400" height="400" patternUnits="userSpaceOnUse">${base}<rect width="400" height="400" fill="url(#print)"/><rect width="400" height="400" fill="url(#weave)"/></pattern>`;
}

/** The bare garment in its own coordinate system, padded so that hoods and collars fit. */
function garmentSvg(p: PhotoParams) {
  const { w, h } = SIZE[p.kind];
  const pen = new Pen(p);
  DRAW[p.kind](pen, w, h);
  const defs = `${fabric(p)}
    <linearGradient id="shade" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="${w}" y2="${h * 0.5}">
      <stop offset="0" stop-color="#fff" stop-opacity="${p.texture === "leder" || p.texture === "nylon" ? 0.2 : 0.1}"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".2"/>
    </linearGradient>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>`;
  return { width: w + PAD * 2, height: h + PAD * 2, defs, body: `<g transform="translate(${PAD} ${PAD})">${pen.out}</g>` };
}

/** Transparent, tightly cropped picture of the garment. */
export async function renderCutout(item: DemoItem): Promise<Buffer> {
  const g = garmentSvg(item.photo);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${g.width}" height="${g.height}"><defs>${g.defs}</defs>${g.body}</svg>`;
  return sharp(Buffer.from(svg)).trim({ background: { r: 0, g: 0, b: 0, alpha: 0 }, threshold: 1 }).png().toBuffer();
}

function sceneSvg(p: PhotoParams): string {
  const [a, b] = [p.sceneColor, p.sceneColor2];
  if (p.scene === "boden") {
    let boards = "";
    for (let x = 0; x < 1200; x += 170) boards += `<rect x="${x}" width="168" height="1600" fill="${mix(a, x % 340 ? "#000000" : "#ffffff", 0.05)}"/><path d="M${x + 169} 0V1600M${x} ${(x * 7 + p.seed * 31) % 1600}h170" stroke="#000" stroke-opacity=".3" stroke-width="3"/>`;
    return boards;
  }
  if (p.scene === "bett") {
    let folds = "";
    for (let i = 0; i < 9; i++) folds += `<path d="M${-100 + i * 160} 1700C${i * 150} ${900 + i * 40} ${200 + i * 130} 600 ${i * 170} -100" stroke="${i % 2 ? "#fff" : "#000"}" stroke-opacity=".12" stroke-width="46" fill="none" filter="url(#soft)"/>`;
    return `<rect width="1200" height="1600" fill="${a}"/>${folds}`;
  }
  return `<rect width="1200" height="1600" fill="${a}"/><rect y="1370" width="1200" height="230" fill="${mix(b, "#000000", 0.25)}"/><rect y="1340" width="1200" height="34" fill="${mix(a, "#ffffff", 0.35)}"/>`;
}

/** 1200 x 1600 JPEG that looks like a quick picture at home, including bad light. */
export async function renderPhoto(item: DemoItem): Promise<Buffer> {
  const p = item.photo;
  const g = garmentSvg(p);
  const fit = Math.min(1000 / g.width, 1380 / g.height) * p.scale;
  const place = `translate(${600 + p.dx} ${(p.scene === "wand" ? 720 : 800) + p.dy}) rotate(${p.rotation}) scale(${fit}) translate(${-g.width / 2} ${-g.height / 2})`;
  const lit = 600 + p.lightX * 600;
  const warm = p.warm >= 0 ? "#ff9d3c" : "#5d8cff";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1600"><defs>${g.defs}
      <filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur in="SourceAlpha" stdDeviation="11"/><feOffset dx="${-p.lightX * 14}" dy="14"/><feComponentTransfer><feFuncA type="linear" slope=".45"/></feComponentTransfer><feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <radialGradient id="lamp" gradientUnits="userSpaceOnUse" cx="${lit}" cy="420" r="1350"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${0.25 + (1 - p.light) * 0.7}"/></radialGradient>
    </defs>${sceneSvg(p)}<g transform="${place}" filter="url(#drop)">${g.body}</g>
    <rect width="1200" height="1600" fill="#000" opacity="${(1 - p.light) * 0.55}"/>
    <rect width="1200" height="1600" fill="${warm}" opacity="${Math.abs(p.warm) * 0.09}"/>
    <rect width="1200" height="1600" fill="url(#lamp)"/></svg>`;
  const grain = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#808080", noise: { type: "gaussian", mean: 128, sigma: 6 + p.noise * 14 } } })
    .resize(1200, 1600).png().toBuffer();
  return sharp(Buffer.from(svg)).composite([{ input: grain, blend: "soft-light" }]).jpeg({ quality: 82 }).toBuffer();
}

/** The crop a person would choose for this photo: the garment with a little air around it. */
export function photoCrop(item: DemoItem) {
  const p = item.photo;
  const { w, h } = SIZE[p.kind];
  const fit = Math.min(1000 / (w + PAD * 2), 1380 / (h + PAD * 2)) * p.scale;
  const width = Math.min(1, (w * fit * 1.12 + 40) / 1200);
  const height = Math.min(1, (h * fit * 1.12 + 40) / 1600);
  const clamp = (v: number, size: number) => Math.max(0, Math.min(1 - size, v));
  const [cx, cy] = [(600 + p.dx) / 1200, ((p.scene === "wand" ? 720 : 800) + p.dy) / 1600];
  return { x: clamp(cx - width / 2, width), y: clamp(cy - height / 2, height), width, height };
}
