import { z } from "zod";
import { GARMENT_TERMS, QUESTIONS, SIZE_KINDS, STEPS, type Question } from "@/lib/domain/style-questions";

export type Size = { kind: string; size: string; brand: string };
export type Marks = Record<string, string>;
export type Answer = string | number | boolean | string[] | Marks | Size[];
export type Answers = Record<string, Answer>;

const word = z.string().trim().min(1).max(40);
function schemaOf(q: Question): z.ZodType<Answer> {
  switch (q.kind) {
    case "text":
    case "area": return z.string().trim().max(q.max);
    case "number": return z.number().min(q.min).max(q.max);
    case "toggle": return z.boolean();
    case "one":
    case "scale": return z.enum(q.options.map(([value]) => value));
    case "many": return z.array(q.own ? word : z.enum(q.options)).max(60);
    case "marks": return z.record(q.own ? word : z.string().refine((name) => q.options.includes(name)), z.enum(q.marks.map(([value]) => value)))
      .refine((marks) => Object.keys(marks).length <= 80 && (!q.single || Object.values(marks).filter((m) => m === q.single).length <= 1));
    case "sizes": return z.array(z.object({ kind: z.enum(SIZE_KINDS), size: z.string().trim().min(1).max(20), brand: z.string().trim().max(40) })).max(40);
  }
}
/** A change to some answers. null takes an answer back; questions that do not exist are dropped. */
export const answersPatch = z.object(Object.fromEntries(QUESTIONS.map((q) => [q.key, schemaOf(q).nullable().optional()])));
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

/** An answer in words, or null when there is none. */
export function inWords(q: Question, answer: Answer | undefined): string | null {
  if (isEmpty(answer)) return null;
  switch (q.kind) {
    case "one":
    case "scale": return q.options.find(([value]) => value === answer)?.[1] ?? null;
    case "number": return `${answer} ${q.unit}`;
    case "toggle": return "Ja";
    case "many": return (answer as string[]).join(", ");
    case "sizes": return (answer as Size[]).map((s) => `${s.kind}${s.brand ? ` (${s.brand})` : ""} ${s.size}`).join(", ");
    case "marks": return q.marks.map(([mark, label]) => [label, marked(answer, mark)] as const).filter(([, names]) => names.length).map(([label, names]) => `${label}: ${names.join(", ")}`).join(" · ");
    default: return answer as string;
  }
}

/** The profile as the AI gets it. Body data only with consent, the name never, shopping only when it is allowed. */
export function forAi(answers: Answers): Record<string, string> {
  const shopping = new Set(STEPS.find((s) => s.id === "einkauf")!.questions.map((q) => q.key).filter((k) => k !== "brands"));
  const facts: Record<string, string> = {};
  for (const q of QUESTIONS) {
    if (q.key === "displayName" || q.key === "shareBodyData" || (q.body && answers.shareBodyData !== true) || (shopping.has(q.key) && answers.shopping !== true)) continue;
    const words = inWords(q, answers[q.key]);
    if (words) facts[facts[q.label] ? `${q.label} (${q.key})` : q.label] = words.slice(0, 600);
  }
  return facts;
}

export type DnaRow = { step: string; label: string; value: string };
const list = (names: string[], last = "und") => (names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} ${last} ${names.at(-1)}`);
/** Only what the person said. Whatever is missing stays away instead of being filled in. */
export function styleDna(answers: Answers): { rows: DnaRow[]; summary: string } {
  const words = (key: string) => inWords(QUESTIONS.find((q) => q.key === key)!, answers[key]);
  const main = marked(answers.styles, "main"), often = marked(answers.styles, "often"), some = marked(answers.styles, "some");
  const colors = [...marked(answers.colors, "like"), ...marked(answers.colors, "often")];
  const fits = marked(answers.fits, "like");
  const goals = [...marked(answers.goals, "main"), ...marked(answers.goals, "also")];
  const accessories = [words("jewelry"), (answers.metals as string[] | undefined)?.join(", "), marked(answers.accessories, "like").join(", ")].filter(Boolean).join(" · ");
  const rows = ([
    ["stil", "Hauptstil", main.join()], ["stil", "Nebenstile", [...often, ...some].join(" / ")], ["farben", "Farben", colors.join(" / ")], ["schnitt", "Passform", fits.join(" / ")],
    ["accessoires", "Accessoires", accessories], ["kultur", "Musik", (answers.genres as string[] | undefined)?.join(" / ") ?? ""], ["ki", "Experimente", words("experiment") ?? ""], ["ziele", "Ziele", goals.join(" / ")],
  ] as const).filter(([, , value]) => value).map(([step, label, value]) => ({ step, label, value }));

  const sentences: string[] = [];
  const side = [...often, ...some].slice(0, 3);
  if (main.length) sentences.push(`Deine Basis ist ${main[0]}${side.length ? `, dazu ${side.length > 1 ? "kommen" : "kommt"} ${list(side)}` : ""}.`);
  else if (side.length) sentences.push(`Du bewegst dich zwischen ${list(side)}.`);
  if (colors.length) sentences.push(`Am liebsten trägst du ${list(colors.slice(0, 4))}.`);
  if (fits.length) sentences.push(`Beim Schnitt magst du ${list(fits.slice(0, 3))}.`);
  if (answers.jewelry === "Dezent" || answers.jewelry === "Auffällig") sentences.push(`Schmuck ist bei dir ${low(answers.jewelry)}.`);
  const avoided = [...marked(answers.styles, "avoid"), ...marked(answers.colors, "avoid"), ...marked(answers.fits, "avoid"), ...marked(answers.garments, "avoid")].slice(0, 4);
  if (avoided.length) sentences.push(`Nicht deins: ${list(avoided)}.`);
  if (goals.length) sentences.push(`Du willst: ${list(goals.slice(0, 3))}.`);
  return { rows, summary: sentences.join(" ") };
}
