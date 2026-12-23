export type Lch = { l: number; c: number; h: number };

export function hexToLch(hex: string): Lch {
  const channel = (offset: number) => {
    const v = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = [channel(1), channel(3), channel(5)];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459426 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  const okL = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const a = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const bb = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  return { l: okL, c: Math.hypot(a, bb), h: ((Math.atan2(bb, a) * 180) / Math.PI + 360) % 360 };
}

/** Distance in OKLab. Photos of one garment in different light stay well below the distance of neighbouring colours. */
export function colorGap(a: string, b: string): number {
  const [p, q] = [a, b].map((value) => {
    const { l, c, h } = hexToLch(value);
    const angle = (h * Math.PI) / 180;
    return [l, c * Math.cos(angle), c * Math.sin(angle)];
  });
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
/** The name in the list whose shade comes closest. */
export const nearestColor = (hex: string, list: readonly (readonly [name: string, hex: string])[]): string =>
  list.reduce((best, entry) => (colorGap(hex, entry[1]) < colorGap(hex, best[1]) ? entry : best))[0];

export const isNeutral = (color: Lch) => color.c < 0.045 || (color.l < 0.36 && color.c < 0.08);
export const hueDistance = (a: Lch, b: Lch) => {
  const d = Math.abs(a.h - b.h) % 360;
  return d > 180 ? 360 - d : d;
};

/** 0 = same tone, 1 = black against white or strong complementary colours. */
export function contrastOf(a: Lch, b: Lch): number {
  const light = Math.abs(a.l - b.l) / 0.75;
  const hue = isNeutral(a) || isNeutral(b) ? 0 : (hueDistance(a, b) / 180) * Math.min(1, (a.c + b.c) / 0.25);
  return Math.min(1, Math.max(light, hue, light * 0.6 + hue * 0.6));
}

/** General colour harmony, independent of taste: awkward are two loud colours with a middling hue distance. */
export function harmonyOf(a: Lch, b: Lch): number {
  if (isNeutral(a) || isNeutral(b)) return 0.8;
  const d = hueDistance(a, b);
  if (d < 35) return 1;
  if (d > 140) return 0.75;
  const loud = Math.min(1, (a.c + b.c) / 0.3);
  return 0.7 - 0.5 * loud * (1 - Math.abs(d - 87) / 53);
}
