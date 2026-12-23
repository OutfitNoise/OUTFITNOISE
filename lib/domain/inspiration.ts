import type { T } from "@/i18n/types";
import type { Inspiration } from "@/lib/ai/schemas";
import type { Kind } from "@/lib/domain/inspiration-kinds";
import { answersPatch } from "@/lib/domain/style-answers";
import { optionLabel, questionLabel, type Answers, type AnswersPatch, type Marks } from "@/lib/domain/style-profile";
import { QUESTIONS, type Question } from "@/lib/domain/style-questions";
import { canonical } from "@/lib/domain/vocabulary";

/** The questions of the style profile that a picture can answer, and the mark an agreed answer gets. Lists have no marks. */
const FEATURES: Record<string, Record<Kind, string> | null> = {
  styles: { worn: "often", liked: "some" }, colors: { worn: "often", liked: "like" }, patterns: { worn: "like", liked: "like" }, fitsTop: { worn: "like", liked: "like" }, fitsBottom: { worn: "like", liked: "like" },
  garments: { worn: "like", liked: "like" }, accessories: { worn: "like", liked: "like" }, metals: null, silhouettes: null,
};
type Listed = Extract<Question, { kind: "marks" | "many" }>;
const listed = QUESTIONS.filter((q): q is Listed => q.key in FEATURES);
/** Goes into the prompt, so that the answer fits the profile. */
export const featureOptions = (t: T) => Object.fromEntries(listed.map((q) => [q.key, { question: questionLabel(t, q), values: q.options, own: !!q.own }]));

export type Finding = { feature: string; label: string; value: string; /** On how many pictures. */ pictures: number; /** The profile says the opposite so far. */ against: boolean };
export type Chosen = { feature: string; value: string };
const low = (s: string) => s.toLocaleLowerCase("de");
const PER_FEATURE = 6;

/** Only answers that exist in the profile and are new to it, in the order of the questions, most frequent first. */
export function checkedFindings(t: T, found: Inspiration["findings"], answers: Answers, count: number): Finding[] {
  return listed.flatMap((q) => {
    const known = answers[q.key] ?? {};
    const marks: Marks = Array.isArray(known) ? Object.fromEntries((known as string[]).map((v) => [v, "like"])) : (known as Marks);
    const markOf = new Map(Object.entries(marks).map(([name, mark]) => [low(name), mark]));
    const rows = new Map<string, Finding>();
    for (const { feature, value, pictures } of found) {
      if (feature !== q.key) continue;
      const word = q.words ? canonical(q.words, value) : value;
      const option = q.options.find((o) => low(o) === low(word) || low(optionLabel(t, q, o)) === low(word)) ?? (q.own && value ? value : null);
      if (!option || rows.has(low(option)) || (markOf.has(low(option)) && markOf.get(low(option)) !== "avoid")) continue;
      rows.set(low(option), { feature, label: questionLabel(t, q), value: option, pictures: Math.min(count, Math.max(1, pictures)), against: markOf.has(low(option)) });
    }
    return [...rows.values()].sort((a, b) => b.pictures - a.pictures).slice(0, PER_FEATURE);
  });
}

/** What the person agreed to, added to the answers they have. Null when something in it is no valid answer. */
export function withChosen(answers: Answers, chosen: Chosen[], kind: Kind): AnswersPatch | null {
  const patch: AnswersPatch = {};
  for (const { feature, value } of chosen) {
    const q = listed.find((l) => l.key === feature);
    if (!q) return null;
    const mark = FEATURES[feature]?.[kind];
    const now = patch[feature] ?? answers[feature];
    if (mark) patch[feature] = { ...Object.fromEntries(Object.entries((now ?? {}) as Marks).filter(([name]) => low(name) !== low(value))), [value]: mark };
    else patch[feature] = [...new Set([...((now ?? []) as string[]), value])];
  }
  const parsed = answersPatch.safeParse(patch);
  return parsed.success ? (parsed.data as AnswersPatch) : null;
}
