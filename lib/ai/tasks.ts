import "server-only";
import { z } from "zod";
import { translatorFor } from "@/i18n/translator";
import { languageOf } from "@/lib/ai/language";
import { getUserAiClient, type AiClient, type ModelKind } from "@/lib/ai/client";
import { codeForPlan } from "@/lib/ai/chatgpt-wire";
import type { AiAccess } from "@/lib/ai/credentials";
import { AiError, type AiErrorCode } from "@/lib/ai/errors";
import { generatePlain, generateStructured, parseJson } from "@/lib/ai/generate";
import { prepareImage, probeImage } from "@/lib/ai/image";
import { editPicture } from "@/lib/ai/image-edit";
import { consumeAiLimit } from "@/lib/ai/limits";
import {
  analysisPrompt, chatPrompt, comparisonPrompt, CUTOUT_PROMPT, inspirationPrompt, imageProbe, outfitScanPrompt, productMatchPrompt, productSearchPrompt, ratingPrompt, recreationPrompt, looksPrompt, textProbe, weekPrompt, type LooksBrief, type RecreationBrief, type ChatContext, type Prompt, type RatingContext, type WeekBrief,
} from "@/lib/ai/prompts";
import { codeForResponse } from "@/lib/ai/provider-errors";
import {
  chatAnswerSchema, comparisonSchema, foundProductsSchema, productVerdictSchema, inspirationSchema, itemAnalysisSchema, outfitScanSchema, ratingAnswerSchema, looksAnswerSchema, MAX_PICTURED, MOST_LOOKS, MOST_RECREATED, picturedSchema, proposedLookSchema, recreatedLookSchema, recreationSchema, weekAnswerSchema, weekLookSchema, type ChatAnswer, type Comparison, type Inspiration, type ItemAnalysis,
  type FoundProduct, type ProductVerdict, type RatingAnswer, type LooksAnswer, type ProposedLook, type ProposedRecreation, type ProposedWeekLook, type ScannedGarment,
} from "@/lib/ai/schemas";
import { searchWeb, type WebAnswer } from "@/lib/ai/web-search";
import type { Facts } from "@/lib/domain/recognize";
import { linesOf, type Line, type PicturedGarment } from "@/lib/domain/recreate";
import { lookDistance, MIN_DISTANCE, type Violation } from "@/lib/domain/rules";
import { comboKey, lookKey, slotOf, type Look } from "@/lib/domain/types";
import { featureOptions } from "@/lib/domain/inspiration";
import type { Kind } from "@/lib/domain/inspiration-kinds";

// Order in every task: settings (free), picture (free), limit (committed), provider call.

/** An outfit photo is read larger than one garment, so that rings and chains can still be seen. The same for the scan and the rating. */
const OUTFIT_EDGE = 1536;

/** Upper bounds for what one prompt may contain, whatever the caller passes. */
const MAX_GARMENTS = 80;
/** The looks of a day are built from the wardrobe as a whole. */
const MAX_WARDROBE = 220;

export async function analyzeItemPhoto(userId: string, photo: Buffer): Promise<ItemAnalysis> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  const image = await prepareImage(photo);
  await consumeAiLimit(userId, "analysis");
  return generateStructured({ client, kind: "vision", prompt: analysisPrompt(await languageOf(userId)), image, schema: itemAnalysisSchema });
}

/** Every garment on one photo with its place and attributes. The photo stays in memory. */
export async function scanOutfit(userId: string, photo: Buffer): Promise<ScannedGarment[]> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  const image = await prepareImage(photo, OUTFIT_EDGE);
  await consumeAiLimit(userId, "scan");
  const { garments } = await generateStructured({
    client, kind: "vision", prompt: outfitScanPrompt(await languageOf(userId)), image, schema: outfitScanSchema,
    // Up to sixteen full descriptions in one answer.
    timeoutMs: 120_000, maxOutputTokens: 16_000,
  });
  return garments;
}

/** The photo stays in memory. The answer is unchecked: callers pass it through checkedRating. */
export async function rateOutfit(userId: string, input: { image: Buffer; context: RatingContext; signal?: AbortSignal }): Promise<RatingAnswer> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  const image = await prepareImage(input.image, OUTFIT_EDGE);
  await consumeAiLimit(userId, "rating");
  const prompt = ratingPrompt({ ...input.context, options: input.context.options.slice(0, MAX_GARMENTS) }, await languageOf(userId));
  // The rating and up to sixteen full descriptions in one answer.
  return generateStructured({ client, kind: "vision", prompt, image, schema: ratingAnswerSchema, signal: input.signal, timeoutMs: 120_000, maxOutputTokens: 16_000 });
}

export async function compareGarments(userId: string, input: { sheet: Buffer; candidates: number[]; signal?: AbortSignal }): Promise<Comparison["rows"]> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  await consumeAiLimit(userId, "compare");
  const { rows } = await generateStructured({
    client, kind: "vision", prompt: comparisonPrompt(input.candidates), image: input.sheet, schema: comparisonSchema, signal: input.signal, timeoutMs: 60_000,
  });
  return rows;
}

/** Only the words the person has seen leave the server, no photo and nothing about the person. Unchecked: every address still has to be read. */
export async function findProducts(userId: string, input: { query: string; country: string; used: boolean; wanted?: boolean; without: string[] }): Promise<Pick<WebAnswer, "sources" | "images"> & { /** Null: the answer was unreadable. */ products: FoundProduct[] | null }> {
  const client = await getUserAiClient(userId);
  client.modelName("text");
  const { dialect } = client;
  if (!dialect) throw new AiError("search_unsupported");
  await consumeAiLimit(userId, "search");
  const { text, sources, images } = await searchWeb(client, dialect, productSearchPrompt(input, await languageOf(userId)), input.country);
  // Without readable picks the pages named by the search tool still count.
  return { sources, images, products: foundProductsSchema.safeParse(parseJson(text)).data?.products ?? null };
}

export async function judgeProducts(userId: string, input: { sheet: Buffer; candidates: number }): Promise<ProductVerdict[]> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  await consumeAiLimit(userId, "compare");
  const { products } = await generateStructured({ client, kind: "vision", prompt: productMatchPrompt(input.candidates, await languageOf(userId)), image: input.sheet, schema: productVerdictSchema, timeoutMs: 80_000 });
  return products;
}

/** One garment without its background, as the model drew it. */
export async function removeBackground(userId: string, photo: Buffer): Promise<Buffer> {
  const client = await getUserAiClient(userId);
  client.modelName("image");
  const { dialect } = client;
  if (!dialect || dialect === "chatgpt") throw new AiError("edit_unsupported");
  const image = await prepareImage(photo);
  await consumeAiLimit(userId, "cutout");
  return editPicture(client, dialect, CUTOUT_PROMPT, image);
}

/** The sheet stays in memory. Unchecked: callers pass the findings through checkedFindings. */
export async function readInspiration(userId: string, input: { sheet: Buffer; count: number; kind: Kind; signal?: AbortSignal }): Promise<Inspiration> {
  const client = await getUserAiClient(userId);
  client.model("vision");
  // Up to six pictures share this one, so it may be larger than a single photo.
  const image = await prepareImage(input.sheet, 1536);
  await consumeAiLimit(userId, "inspiration");
  const prompt = inspirationPrompt({ count: input.count, worn: input.kind === "worn", features: featureOptions(translatorFor("en")) }, await languageOf(userId));
  return generateStructured({ client, kind: "vision", prompt, image, schema: inspirationSchema, signal: input.signal, timeoutMs: 100_000 });
}

/** One answer in the conversation. Unchecked: callers pass it through checkedAnswer. */
export async function answerChat(userId: string, context: ChatContext, signal?: AbortSignal): Promise<ChatAnswer> {
  const client = await getUserAiClient(userId);
  client.model("text");
  await consumeAiLimit(userId, "chat");
  const prompt = chatPrompt({ ...context, options: context.options.slice(0, MAX_GARMENTS) }, await languageOf(userId));
  return generateStructured({ client, kind: "text", prompt, schema: chatAnswerSchema, signal, timeoutMs: 60_000 });
}

export type RankedLook = { look: Look; title: string; reason: string };
type Candidate = RankedLook & { score: number };

const MAX_LOOKS = 4;
/** So many good looks appear as soon as they are written. The last place waits for the best of the rest. */
const AT_ONCE = MAX_LOOKS - 1;
/** With fewer good ones than this, a second question is worth the wait if rules were the reason. */
const ENOUGH = 2;
/** The model calls everything below a filler. Such a look is shown only if there is no better one. */
const GOOD = 6;
/** For both rounds together. A person is waiting, and a proxy in front of the app gives up after a while too. */
const LOOKS_MS = 105_000;
const WORTH_MS = 25_000;

/** Asks for looks, with the sheets if there are any. A provider that refuses pictures gets the descriptions alone, from then on. `picture`: what the question is about. It stays. */
function stylist(client: AiClient, sheets: Buffer[], until: number, { picture, signal }: { picture?: Buffer; signal?: AbortSignal } = {}) {
  return async function ask<T>(schema: z.ZodType<T>, promptWith: (sheets: number) => Prompt, each: NonNullable<Parameters<typeof generateStructured<T>>[0]["each"]>): Promise<T> {
    const image = [...(picture ? [picture] : []), ...sheets];
    try {
      return await generateStructured({
        client, kind: image.length ? "vision" : "text", prompt: promptWith(sheets.length), image: image.length ? image : undefined, schema, each, signal,
        // Several planned and reviewed looks, and models that think before they write need room for that too.
        timeoutMs: Math.max(1_000, until - Date.now()), maxOutputTokens: 16_000,
      });
    } catch (error) {
      if (!sheets.length || !(error instanceof AiError) || error.code !== "images_unsupported") throw error;
      sheets = [];
      return ask(schema, promptWith, each);
    }
  };
}
const inWords = (violations: Violation[]) => violations.map((v) => ("slot" in v ? `${v.kind}: ${v.slot}` : v.kind));

type LooksInput = {
  brief: LooksBrief;
  /** Pictures of the pieces, numbered as in `brief`. */
  sheets?: Buffer[];
  check: (look: Look) => Violation[];
  /** Keys of looks the person already saw. */
  known: ReadonlySet<string>;
  /** Told at once about every look that is certain to be in the result, in the same order. */
  onLook?: (look: RankedLook) => void;
};
/**
 * The looks of a day, put together by the provider. With `sheets` the model for pictures sees the pieces; a provider that refuses
 * pictures gets the description alone. What cannot be worn is dropped, and if too little is left, asked once more with the reasons.
 */
export async function suggestLooks(userId: string, input: LooksInput): Promise<RankedLook[]> {
  const brief = { ...input.brief, options: input.brief.options.slice(0, MAX_WARDROBE) };
  const client = await getUserAiClient(userId);
  const sheets = input.sheets ?? [];
  client.model(sheets.length ? "vision" : "text");
  await consumeAiLimit(userId, "looks");
  const language = await languageOf(userId);
  const until = Date.now() + LOOKS_MS;
  const choice = chooseLooks(brief, input);
  const ask = stylist(client, sheets, until);
  const ids = new Map(brief.options.map((garment) => [garment.id, garment]));
  let rejected: { itemIds: string[]; problems: string[] }[] = [];
  for (let round = 0; round < 2; round++) {
    let answer: LooksAnswer;
    try {
      const shown = [...brief.shown, ...choice.kept().map(({ look }) => look.map((w) => w.itemId))];
      answer = await ask(looksAnswerSchema, (count) => looksPrompt({ ...brief, shown }, rejected, language, count), {
        of: "looks", most: MOST_LOOKS, tell: (item) => { const look = proposedLookSchema.safeParse(item); if (look.success) choice.consider(look.data); },
      });
    } catch (error) {
      // What was found before the provider gave up is still good.
      if (choice.kept().length) break;
      throw error;
    }
    // Whoever did not write piece by piece comes in here as a whole. Nothing counts twice.
    answer.looks.forEach(choice.consider);
    const accepted = choice.kept();
    rejected = answer.looks.flatMap(({ itemIds }) => {
      const look = itemIds.flatMap((itemId) => (ids.has(itemId) ? [{ slot: slotOf(ids.get(itemId)!), itemId }] : []));
      const problems = inWords(input.check(look));
      if (look.length < itemIds.length) problems.unshift("unknown_item");
      return problems.length ? [{ itemIds, problems }] : accepted.length ? [] : [{ itemIds, problems: ["already_shown"] }];
    });
    const enough = accepted.length > ENOUGH || accepted.filter(({ score }) => score >= GOOD).length >= ENOUGH;
    if (accepted.length && (enough || !rejected.length || until - Date.now() < WORTH_MS)) break;
  }
  return choice.result();
}

export type RecreatedLook = RankedLook & { lines: Line[] };
type RecreationInput = {
  brief: RecreationBrief;
  /** The look to rebuild. It stays in memory. */
  photo: Buffer;
  sheets: Buffer[];
  /** What is stored about the pieces in `brief`. */
  facts: ReadonlyMap<string, Facts>;
  /** `strict`: an open position counts although the closet has something for it. */
  check: (look: Look, strict: boolean) => Violation[];
  signal?: AbortSignal;
  onLook?: (look: RecreatedLook) => void;
};
const MAX_RECREATED = 3;
/**
 * The look of a picture, rebuilt from own pieces, the nearest first. Asks once more only when nothing of the first answer can be
 * worn. `garments` is empty when the picture shows no clothes.
 */
export async function recreateLook(userId: string, input: RecreationInput): Promise<{ garments: PicturedGarment[]; looks: RecreatedLook[] }> {
  const brief = { ...input.brief, options: input.brief.options.slice(0, MAX_WARDROBE) };
  const client = await getUserAiClient(userId);
  client.model("vision");
  const picture = await prepareImage(input.photo, OUTFIT_EDGE);
  await consumeAiLimit(userId, "looks");
  const language = await languageOf(userId);
  const until = Date.now() + LOOKS_MS;
  const ask = stylist(client, input.sheets, until, { picture, signal: input.signal });
  const slots = new Map(brief.options.map((g) => [g.id, slotOf(g)]));
  let garments: PicturedGarment[] = [];
  const kept: RecreatedLook[] = [];
  /** Keeps a good look and tells it at once. Otherwise says what is wrong with it. */
  const consider = ({ parts, title, reason }: ProposedRecreation, strict = true): string[] => {
    const own = parts.filter((p) => slots.has(p.itemId));
    const look = own.map(({ itemId }) => ({ slot: slots.get(itemId)!, itemId }));
    // Whoever reads the answer while it is written sees every look a second time at the end.
    if (kept.some((other) => lookKey(other.look) === lookKey(look))) return [];
    const lines = linesOf(garments, own, input.facts);
    const problems = inWords(input.check(look, strict));
    if (own.length < parts.length) problems.push("unknown_item");
    if (lines.every(({ verdict }) => verdict === "missing" || verdict === "added")) problems.push("nothing_from_the_picture");
    if (kept.some((other) => lookDistance(other.look, look) === 0)) problems.push("too_similar");
    if (problems.length || kept.length === MAX_RECREATED) return problems;
    const next = { look, title, reason, lines };
    kept.push(next);
    input.onLook?.(next);
    return [];
  };
  let proposed: ProposedRecreation[] = [];
  let rejected: { itemIds: string[]; problems: string[] }[] = [];
  for (let round = 0; round < 2; round++) {
    const before = garments;
    try {
      const answer = await ask(recreationSchema, (count) => recreationPrompt(brief, rejected, language, count), [
        { of: "garments", most: MAX_PICTURED, tell: (item, index) => { const found = picturedSchema.safeParse(item); garments = [...garments.slice(0, index), ...(found.success ? [found.data] : [])]; } },
        { of: "looks", most: MOST_RECREATED, tell: (item) => { const look = recreatedLookSchema.safeParse(item); if (look.success) consider(look.data); } },
      ]);
      garments = answer.garments;
      proposed = answer.looks;
    } catch (error) {
      // What was found before the provider gave up is still good, and the looks of the first answer count with its garments.
      if (!kept.length) garments = before;
      if (kept.length || proposed.length) break;
      throw error;
    }
    rejected = proposed.flatMap((look) => { const problems = consider(look); return problems.length ? [{ itemIds: look.parts.map((p) => p.itemId), problems }] : []; });
    if (kept.length || !rejected.length || until - Date.now() < WORTH_MS) break;
  }
  // An unfinished look is still an answer to the question what is missing.
  if (!kept.length) for (const look of proposed) consider(look, false);
  return { garments, looks: kept };
}

export type WeekLook = RankedLook & { day: number };
type WeekInput = Pick<LooksInput, "sheets"> & {
  brief: WeekBrief;
  /** What speaks against this look on this day, next to the looks that are certain so far. */
  check: (day: number, look: Look, certain: ReadonlyMap<number, Look>) => Violation[] | string;
  /** Told at once about every look that stays. */
  onLook?: (look: WeekLook) => void;
};
/**
 * One look for each of several days, put together by the provider in one question, because only then it sees what it has already used.
 * Days whose look cannot stay are asked for once more. Those that are still open after that are missing in the result.
 */
export async function suggestWeek(userId: string, input: WeekInput): Promise<WeekLook[]> {
  const brief = { ...input.brief, options: input.brief.options.slice(0, MAX_WARDROBE) };
  const client = await getUserAiClient(userId);
  const sheets = input.sheets ?? [];
  client.model(sheets.length ? "vision" : "text");
  await consumeAiLimit(userId, "looks");
  const language = await languageOf(userId);
  const until = Date.now() + LOOKS_MS;
  const ask = stylist(client, sheets, until);
  const slots = new Map(brief.options.map((g) => [g.id, slotOf(g)]));
  const certain = new Map<number, WeekLook>();
  let rejected: { day: number; itemIds: string[]; problems: string[] }[] = [];
  const consider = ({ day, itemIds, title, reason }: ProposedWeekLook) => {
    if (certain.has(day) || !brief.days.some((d) => d.day === day)) return;
    const look = itemIds.flatMap((itemId) => (slots.has(itemId) ? [{ slot: slots.get(itemId)!, itemId }] : []));
    const against = look.length < itemIds.length ? "unknown_item" : input.check(day, look, new Map([...certain].map(([n, l]) => [n, l.look])));
    if (against.length) return void rejected.push({ day, itemIds, problems: typeof against === "string" ? [against] : inWords(against) });
    certain.set(day, { day, look, title, reason });
    input.onLook?.(certain.get(day)!);
  };
  for (let round = 0; round < 2; round++) {
    const days = brief.days.filter((d) => !certain.has(d.day));
    if (!days.length || (round > 0 && until - Date.now() < WORTH_MS)) break;
    const fixed = [...brief.fixed, ...[...certain.values()].map(({ day, look }) => ({ day, itemIds: look.map((w) => w.itemId) }))];
    const before = rejected.filter((r) => !certain.has(r.day));
    rejected = [];
    try {
      const { looks } = await ask(weekAnswerSchema, (count) => weekPrompt({ ...brief, days, fixed }, before, language, count), {
        of: "looks", most: 2 * days.length, tell: (item) => { const look = weekLookSchema.safeParse(item); if (look.success) consider(look.data); },
      });
      // Whoever did not write piece by piece comes in here as a whole. What was judged on the way is only judged once more.
      rejected = [];
      looks.forEach(consider);
    } catch (error) {
      // What was found before the provider gave up is still good.
      if (certain.size) break;
      throw error;
    }
  }
  if (!certain.size) throw new AiError("invalid_output");
  return [...certain.values()].sort((a, b) => a.day - b.day);
}

/**
 * Only looks made of known garments that pass the rules and differ enough from the others. The first good ones are shown at once and
 * keep their place, because the model writes its best first. Of two similar ones that nobody has seen yet, the better one stays.
 * When an outfit is completed most of it is given, so one other piece is enough to be different.
 */
export function chooseLooks({ options, completes }: Pick<LooksBrief, "options" | "completes">, { check, known, onLook }: Pick<LooksInput, "check" | "known" | "onLook">) {
  const byId = new Map(options.map((garment) => [garment.id, garment]));
  const shown: Candidate[] = [];
  let waiting: Candidate[] = [];
  const alike = (a: Look, b: Look) => (completes ? lookKey(a) === lookKey(b) : lookDistance(a, b) < MIN_DISTANCE);
  return {
    consider({ itemIds, title, reason, score }: ProposedLook): void {
      if (known.has(comboKey(itemIds)) || !itemIds.every((id) => byId.has(id))) return;
      const look = itemIds.map((itemId) => ({ slot: slotOf(byId.get(itemId)!), itemId }));
      if (check(look).length || shown.some((other) => alike(other.look, look))) return;
      const rivals = waiting.filter((other) => alike(other.look, look));
      if (rivals.some((other) => other.score >= score)) return;
      waiting = waiting.filter((other) => !rivals.includes(other));
      const candidate = { look, title, reason, score };
      if (score < GOOD || shown.length >= AT_ONCE) return void waiting.push(candidate);
      shown.push(candidate);
      onLook?.({ look, title, reason });
    },
    kept: (): Candidate[] => [...shown, ...waiting],
    result(): RankedLook[] {
      const rest = waiting.toSorted((a, b) => b.score - a.score);
      const best = [...shown, ...rest.filter(({ score }) => score >= GOOD)].slice(0, MAX_LOOKS);
      return (best.length ? best : rest.slice(0, 1)).map(({ look, title, reason }) => ({ look, title, reason }));
    },
  };
}

export type ModelEntry = { id: string; /** What the provider calls it. */ name: string };
export async function listModels(userId: string, way: AiAccess): Promise<ModelEntry[]> {
  const client = await getUserAiClient(userId, way);
  await consumeAiLimit(userId, "settings");
  const response = await client.get("/models");
  if (!response.ok) throw new AiError((way === "chatgpt" ? codeForPlan : codeForResponse)(response.status, await response.text(), false));
  const body = (await response.json().catch(() => null)) as { data?: unknown; models?: unknown } | null;
  if (way === "chatgpt") return planModels(body?.models);
  const list = Array.isArray(body) ? body : body?.data;
  if (!Array.isArray(list)) throw new AiError("invalid_output");
  const ids = list
    .map((model) => (model as { id?: unknown } | null)?.id)
    .filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 200);
  return [...new Set(ids)].sort((a, b) => a.localeCompare(b)).slice(0, 1_000).map((id) => ({ id, name: id }));
}

/** In the order of OpenAI, the newest one first. Without pictures a model is of little use here, so only those that see are offered. */
function planModels(list: unknown): ModelEntry[] {
  const models = z.array(z.object({ slug: z.string().min(1).max(200), display_name: z.string().max(200).optional(), visibility: z.string().optional(), input_modalities: z.array(z.string()).optional() })).safeParse(list);
  if (!models.success) throw new AiError("invalid_output");
  return models.data.filter((m) => (m.visibility ?? "list") === "list" && (m.input_modalities?.includes("image") ?? true)).map((m) => ({ id: m.slug, name: m.display_name || m.slug }));
}

export type ConnectionTest = Record<ModelKind, "ok" | AiErrorCode>;

/** Two independent answers: a pure text model stays usable for text. */
export async function testConnection(userId: string, way: AiAccess): Promise<ConnectionTest> {
  const client = await getUserAiClient(userId, way);
  await consumeAiLimit(userId, "settings");
  const [text, vision] = await Promise.all([probe(() => askForText(client)), probe(() => askForColor(client))]);
  return { text, vision };
}

async function probe(ask: () => Promise<void>): Promise<"ok" | AiErrorCode> {
  try {
    await ask();
    return "ok";
  } catch (error) {
    if (error instanceof AiError) return error.code;
    throw error;
  }
}

const PROBE_TIMEOUT_MS = 20_000;

async function askForText(client: AiClient): Promise<void> {
  const answer = await generatePlain({ client, kind: "text", prompt: textProbe, timeoutMs: PROBE_TIMEOUT_MS });
  if (!answer) throw new AiError("invalid_output");
}

/** Some servers drop the picture without an error, so the answer itself has to prove that it was seen. */
async function askForColor(client: AiClient): Promise<void> {
  const image = await probeImage();
  const answer = await generatePlain({ client, kind: "vision", prompt: imageProbe, image, timeoutMs: PROBE_TIMEOUT_MS });
  if (!answer) throw new AiError("invalid_output");
  if (!/rot|red/i.test(answer)) throw new AiError("images_unsupported");
}
