const AXIS: Record<string, [string, string]> = {
  contrast: ["Du magst es ruhiger", "Du magst mehr Kontrast"], formality: ["Du magst es legerer", "Du magst es schicker"], warmth: ["Dir ist schnell warm", "Dir ist schnell kalt"],
};
/** A learned weight as a sentence. `nameOf` knows the own garments; null when the garment is gone. */
export function describeLearned({ key, weight }: { key: string; weight: number }, nameOf: (itemId: string) => string | undefined = () => undefined): string | null {
  const [kind, value] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const liked = weight < 0 ? "kommt nicht gut an" : "kommt gut an";
  if (kind === "color") return `${value.slice(0, 1).toLocaleUpperCase("de")}${value.slice(1)} ${liked}`;
  if (kind === "tag") return `Stil „${value}“ ${liked}`;
  if (kind === "item") return nameOf(value) ? `${nameOf(value)}: ${weight < 0 ? "trägst du nicht so gern" : "trägst du gern"}` : null;
  return AXIS[key]?.[weight < 0 ? 0 : 1] ?? key;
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
