import type { RatingAnswer, ScannedGarment } from "@/lib/ai/schemas";
import type { Match } from "@/lib/domain/recognize";

export const CRITERIA = [
  ["fit", "Sitz und Proportionen"], ["color", "Farben"], ["layers", "Schichten"], ["shoes", "Schuhe"], ["accessories", "Accessoires"],
  ["occasion", "Anlass"], ["weather", "Wetter"], ["personal", "Passt zu dir"], ["coherence", "Stimmigkeit"],
] as const;
export type CriterionId = (typeof CRITERIA)[number][0];

export type Detection = Match & {
  found: ScannedGarment;
  /** What the person said about it. */
  decision?: "new" | "owned" | "skip" | "never";
  /** The picture comparison speaks for the first candidate, or against all of them. */
  seen?: "same" | "none";
};
export type Change = { text: string; kind?: "styling" | "accessory" | "swap"; outItemId: string | null; inItemId: string | null; outIndex?: number | null };
/** As stored. Ratings from before the wardrobe check have only the first four criteria and no optional part. */
export type StoredRating = {
  overall: number | null; criteria: Partial<Record<CriterionId, { score: number | null; note: string }>>; strengths: string[]; changes: Change[];
  summary?: string; alternative?: { itemIds: string[]; reason: string } | null; shopping?: string | null; detections?: Detection[]; compared?: boolean;
  /** What the person did not want to read. */
  omit?: string[];
};

export const OMITTABLE = ["Noten", "Verbesserungsvorschläge", "Alternativer Look", "Accessoires"] as const;

/** Still a question: nobody answered, and a comparison could help. */
export const isUnclear = (d: Detection) => !d.decision && !d.itemId && (d.status === "possible_match" || d.status === "uncertain");

/**
 * The answer of the model after our checks. Only garments that are the person's own and free right now survive; what the
 * person does not want to hear is dropped here as well, so that it does not depend on the model.
 */
export function checkedRating(answer: RatingAnswer, rules: {
  free: ReadonlySet<string>; wearable: (itemIds: string[]) => boolean; matches: Match[]; omit: string[]; shopping: boolean;
}): StoredRating {
  const { garments, changes, alternative, shopping, criteria, ...rest } = answer;
  const detections = garments.map((found, i): Detection => ({ found, ...rules.matches[i] }));
  const without = (what: (typeof OMITTABLE)[number]) => rules.omit.includes(what);
  const kept = changes.flatMap((change): Change[] => {
    const outIndex = change.outGarment !== null && detections[change.outGarment - 1] ? change.outGarment - 1 : null;
    const outItemId = outIndex === null ? null : detections[outIndex].itemId;
    // A swap towards a garment nobody owns, or towards the one already worn, is worthless.
    if (change.inItemId !== null && (!rules.free.has(change.inItemId) || change.inItemId === outItemId)) return [];
    if (change.kind === "swap" && change.inItemId === null) return [];
    if (change.kind === "accessory" && without("Accessoires")) return [];
    return [{ text: change.text, kind: change.kind, inItemId: change.inItemId, outItemId, outIndex }];
  });
  const look = alternative && [...new Set(alternative.itemIds)];
  return {
    ...rest, detections, omit: rules.omit,
    criteria: without("Accessoires") ? { ...criteria, accessories: undefined } : criteria,
    changes: without("Verbesserungsvorschläge") ? [] : kept,
    alternative: look && !without("Alternativer Look") && look.every((id) => rules.free.has(id)) && rules.wearable(look) ? { itemIds: look, reason: alternative.reason } : null,
    shopping: rules.shopping && !without("Verbesserungsvorschläge") ? shopping : null,
  };
}
