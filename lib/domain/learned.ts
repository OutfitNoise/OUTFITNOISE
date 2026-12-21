const AXIS: Record<string, [string, string]> = {
  contrast: ["Du magst es ruhiger", "Du magst mehr Kontrast"], formality: ["Du magst es legerer", "Du magst es schicker"], warmth: ["Dir ist schnell warm", "Dir ist schnell kalt"],
};
/** A learned weight as a sentence. */
export function describeLearned({ key, weight }: { key: string; weight: number }): string {
  if (key.startsWith("color:")) return `${key.slice(6, 7).toLocaleUpperCase("de")}${key.slice(7)} kommt gut an`;
  return AXIS[key]?.[weight < 0 ? 0 : 1] ?? key;
}
