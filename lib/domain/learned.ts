import type { T } from "@/i18n/types";
import { wordFor } from "@/lib/domain/words";

const AXES = ["contrast", "formality", "warmth"] as const;
/** A learned weight as a sentence. `nameOf` knows the own garments; null when the garment is gone. */
export function describeLearned(t: T, { key, weight }: { key: string; weight: number }, nameOf: (itemId: string) => string | undefined = () => undefined): string | null {
  const [kind, value] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const taste = weight < 0 ? "disliked" : "liked";
  if (kind === "color") {
    const word = wordFor(t, "colors", value);
    return t(`learned.color.${taste}`, { name: word.slice(0, 1).toLocaleUpperCase(t.locale) + word.slice(1) });
  }
  if (kind === "tag") return t(`learned.tag.${taste}`, { name: value });
  if (kind === "item") return nameOf(value) ? t(`learned.item.${taste}`, { name: nameOf(value)! }) : null;
  const axis = AXES.find((a) => a === key);
  return axis ? t(`learned.axis.${axis}.${weight < 0 ? "less" : "more"}`) : key;
}

/**
 * How much a learned weight counts today. Said once it counts half, and it fades while nobody repeats it, so that taste can
 * change. What the person confirmed stays.
 */
export function trusted(row: { weight: number; evidence: number; confirmed: boolean; updatedAt: Date }, now = Date.now()): number {
  if (row.confirmed) return row.weight;
  const halfYears = Math.max(0, now - row.updatedAt.getTime()) / (182 * 86_400_000);
  return row.weight * (row.evidence < 2 ? 0.5 : 1) * 0.5 ** halfYears;
}
