import { formatterFor, listOf, type Formatter } from "@/i18n/format";
import { labelOr, type T } from "@/i18n/types";
import { GARMENT_TERMS, QUESTIONS, STEPS, type Question } from "@/lib/domain/style-questions";
import { wordFor } from "@/lib/domain/words";

export type Size = { kind: string; size: string; brand: string };
export type Marks = Record<string, string>;
export type Answer = string | number | boolean | string[] | Marks | Size[];
export type Answers = Record<string, Answer>;

export type AnswersPatch = Record<string, Answer | null>;

export const isEmpty = (a: Answer | null | undefined) =>
  a === null || a === undefined || a === "" || a === false || (typeof a === "object" && Object.keys(a).length === 0);

const low = (s: string) => s.toLocaleLowerCase("de");
const marked = (marks: Answer | undefined, ...wanted: string[]) => Object.entries((marks ?? {}) as Marks).filter(([, m]) => wanted.includes(m)).map(([name]) => name);

/** These answers are columns of their own, because the suggestions without AI read them. */
export type Columns = {
  displayName: string; styleText: string; styleTags: string[]; favoriteColors: string[]; contrast: number; commute: "bike" | "walk" | "transit" | "car"; shareBodyData: boolean;
};
export function toAnswers(profile: Columns & { style: Answers }): Answers {
  const styles: Marks = { ...(profile.style.styles as Marks) };
  for (const tag of profile.styleTags) if (!Object.keys(styles).some((s) => low(s) === low(tag))) styles[tag] = "often";
  const colors: Marks = { ...(profile.style.colors as Marks) };
  for (const c of profile.favoriteColors) colors[low(c)] = "like";
  return {
    ...profile.style, styles, colors, displayName: profile.displayName, styleText: profile.styleText,
    contrast: String(profile.contrast), commute: profile.commute, shareBodyData: profile.shareBodyData,
  };
}
export function toColumns(patch: AnswersPatch): { columns: Partial<Columns>; style: AnswersPatch } {
  const { displayName, styleText, contrast, commute, shareBodyData, ...style } = patch;
  const columns: Partial<Columns> = {};
  if (displayName !== undefined) columns.displayName = (displayName as string) ?? "";
  if (styleText !== undefined) columns.styleText = (styleText as string) ?? "";
  if (contrast !== undefined) columns.contrast = Number(contrast ?? 0);
  if (commute !== undefined) columns.commute = (commute as Columns["commute"]) ?? "walk";
  if (shareBodyData !== undefined) columns.shareBodyData = shareBodyData === true;
  if (patch.styles !== undefined) columns.styleTags = marked(patch.styles ?? undefined, "main", "often", "some").map(low);
  if (patch.colors !== undefined) columns.favoriteColors = marked(patch.colors ?? undefined, "like");
  return { columns, style };
}

/** `kinds` are endings of the garment's kind ("jacke" fits "Regenjacke"), `words` its colour, pattern, material and style. */
export type Terms = { kinds: string[]; words: string[] };
/** What the suggestions without AI take from the marks. Liked colours and styles count through their own columns. */
export function likesAndDislikes(style: Answers): { liked: Terms; avoided: Terms } {
  const terms = (mark: string, keys: string[]): Terms => ({
    kinds: marked(style.garments, mark).flatMap((name) => GARMENT_TERMS[name] ?? [name]).map(low),
    words: keys.flatMap((key) => marked(style[key], mark)).map(low),
  });
  return { liked: terms("like", ["patterns", "materials"]), avoided: terms("avoid", ["patterns", "materials", "colors", "styles"]) };
}

export const questionLabel = (t: T, q: Pick<Question, "key">): string => labelOr(t, `styleProfile.questions.${q.key}.label`, q.key);
export const questionHint = (t: T, q: Pick<Question, "key">, part: "hint" | "placeholder" = "hint"): string | undefined => labelOr(t, `styleProfile.questions.${q.key}.${part}`, "") || undefined;
export const stepText = (t: T, id: string, part: "title" | "intro" | "effect"): string => labelOr(t, `styleProfile.steps.${id}.${part}`, id);
/** An option or an own word, as the person reads it. */
export const optionLabel = (t: T, q: Question, value: string): string =>
  "words" in q && q.words ? wordFor(t, q.words, value) : labelOr(t, `styleProfile.questions.${q.key}.options.${value}`, value);
export const markLabel = (t: T, q: Pick<Question, "key">, mark: string): string => labelOr(t, `styleProfile.questions.${q.key}.marks.${mark}`, mark);
export const sizeKindLabel = (t: T, kind: string): string => labelOr(t, `styleProfile.questions.sizes.options.${kind}`, kind);

/** An answer in words, or null when there is none. Without a formatter, measures stay as they are stored. */
export function inWords(t: T, q: Question, answer: Answer | undefined, format?: Formatter): string | null {
  if (isEmpty(answer)) return null;
  switch (q.kind) {
    case "one":
    case "scale": return q.options.includes(answer as string) ? optionLabel(t, q, answer as string) : null;
    case "number": {
      if (q.unit === "eur") return (format ?? formatterFor({ locale: t.locale })).price((answer as number) * 100, { maximumFractionDigits: 0 });
      const { value, unit } = format ? format.measure(answer as number, q.unit) : { value: answer as number, unit: q.unit };
      return t(`styleProfile.units.${unit}`, { value: format ? format.number(value) : value });
    }
    case "toggle": return t("styleProfile.yes");
    case "many": return (answer as string[]).map((value) => optionLabel(t, q, value)).join(", ");
    case "sizes": return (answer as Size[]).map((s) => `${sizeKindLabel(t, s.kind)}${s.brand ? ` (${s.brand})` : ""} ${s.size}`).join(", ");
    case "marks": return q.marks.map((mark) => [markLabel(t, q, mark), marked(answer, mark).map((value) => optionLabel(t, q, value))] as const)
      .filter(([, names]) => names.length).map(([label, names]) => `${label}: ${names.join(", ")}`).join(" · ");
    default: return answer as string;
  }
}

/** Longer answers are cut off. What a person avoids stands at the end of a list of marks, so this must be enough for all of them. */
const MAX_FACT = 2_000;
/** The profile as the AI gets it, in the language of `t`. Body data only with consent, the name never, shopping only when it is allowed. */
export function forAi(t: T, answers: Answers): Record<string, string> {
  const shopping = new Set(STEPS.find((s) => s.id === "einkauf")!.questions.map((q) => q.key).filter((k) => k !== "brands"));
  const facts: Record<string, string> = {};
  for (const q of QUESTIONS) {
    if (q.key === "displayName" || q.key === "shareBodyData" || (q.body && answers.shareBodyData !== true) || (shopping.has(q.key) && answers.shopping !== true)) continue;
    const [label, words] = [questionLabel(t, q), inWords(t, q, answers[q.key])];
    if (words) facts[facts[label] ? `${label} (${q.key})` : label] = words.slice(0, MAX_FACT);
  }
  return facts;
}

export type DnaRow = { step: string; label: string; value: string };
/** Only what the person said. Whatever is missing stays away instead of being filled in. */
export function styleDna(t: T, answers: Answers): { rows: DnaRow[]; summary: string } {
  const question = (key: string) => QUESTIONS.find((q) => q.key === key)!;
  const words = (key: string) => inWords(t, question(key), answers[key]);
  const named = (key: string, ...marks: string[]) => marks.flatMap((mark) => marked(answers[key], mark)).map((value) => optionLabel(t, question(key), value));
  const [main, side] = [named("styles", "main"), named("styles", "often", "some")];
  const colors = named("colors", "like", "often");
  const [top, bottom] = [named("fitsTop", "like"), named("fitsBottom", "like")];
  const goals = named("goals", "main", "also");
  const accessories = [words("jewelry"), words("metals"), named("accessories", "like").join(", ")].filter(Boolean).join(" · ");
  const genres = (answers.genres as string[] | undefined)?.map((value) => optionLabel(t, question("genres"), value)).join(" / ") ?? "";
  const rows = ([
    ["stil", "mainStyle", main.join(" / ")], ["stil", "sideStyles", side.join(" / ")], ["farben", "colors", colors.join(" / ")], ["schnitt", "fitTop", top.join(" / ")], ["schnitt", "fitBottom", bottom.join(" / ")],
    ["accessoires", "accessories", accessories], ["kultur", "music", genres], ["ki", "experiments", words("experiment") ?? ""], ["ziele", "goals", goals.join(" / ")],
  ] as const).filter(([, , value]) => value).map(([step, label, value]) => ({ step, label: t(`styleProfile.dna.${label}`, { count: main.length }), value }));

  const sentences: string[] = [];
  const few = side.slice(0, 3);
  if (main.length) sentences.push(few.length ? t("styleProfile.dna.baseAndMore", { main: listOf(t, main.slice(0, 3)), count: few.length, styles: listOf(t, few) }) : t("styleProfile.dna.base", { main: listOf(t, main.slice(0, 3)) }));
  else if (few.length) sentences.push(t("styleProfile.dna.between", { styles: listOf(t, few) }));
  if (colors.length) sentences.push(t("styleProfile.dna.favoriteColors", { colors: listOf(t, colors.slice(0, 4)) }));
  if (top.length) sentences.push(t("styleProfile.dna.cutTop", { fits: listOf(t, top.slice(0, 3)) }));
  if (bottom.length) sentences.push(t("styleProfile.dna.cutBottom", { fits: listOf(t, bottom.slice(0, 3)) }));
  if (answers.jewelry === "subtle" || answers.jewelry === "bold") sentences.push(t(`styleProfile.dna.jewelry.${answers.jewelry}`));
  // The same cut can be fine on one half of the body and not on the other, so here it says which one is meant.
  const avoidedFits = (["fitsTop", "fitsBottom"] as const).flatMap((key) => named(key, "avoid").map((fit) => t(`styleProfile.dna.avoided_${key}`, { fit })));
  const avoided = [...["styles", "colors"].flatMap((key) => named(key, "avoid")), ...avoidedFits, ...named("garments", "avoid")].slice(0, 4);
  if (avoided.length) sentences.push(t("styleProfile.dna.avoided", { names: listOf(t, avoided) }));
  if (goals.length) sentences.push(t("styleProfile.dna.goalsSentence", { goals: listOf(t, goals.slice(0, 3)) }));
  return { rows, summary: sentences.join(" ") };
}
