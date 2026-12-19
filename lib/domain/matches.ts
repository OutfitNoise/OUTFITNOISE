import { hexToLch } from "@/lib/domain/color";
import type { Garment } from "@/lib/domain/types";

type Kind = Pick<Garment, "category" | "subcategory" | "colorHex">;
const CLOSE = 0.12;

/** Distance in OKLab. Photos of one garment in different light stay well below the distance of neighbouring colours. */
function colorGap(a: string, b: string): number {
  const [p, q] = [a, b].map((hex) => {
    const { l, c, h } = hexToLch(hex);
    const angle = (h * Math.PI) / 180;
    return [l, c * Math.cos(angle), c * Math.sin(angle)];
  });
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/**
 * Own garments that could be the one on the photo, closest first. A hint for the person, never a decision. Garments
 * nobody has described yet come last: they cannot be ruled out.
 */
export function likelyMatches<T extends Kind>(found: Kind, own: T[]): T[] {
  const type = found.subcategory?.toLocaleLowerCase("de");
  return own
    .filter((g) => g.category === found.category)
    .map((g) => {
      if (found.colorHex && g.colorHex) return { g, gap: colorGap(found.colorHex, g.colorHex) };
      if (!g.colorHex && !g.subcategory) return { g, gap: CLOSE };
      return { g, gap: type && g.subcategory?.toLocaleLowerCase("de") === type ? 0 : 1 };
    })
    .filter(({ gap }) => gap <= CLOSE)
    .sort((a, b) => a.gap - b.gap)
    .slice(0, 3)
    .map(({ g }) => g);
}
