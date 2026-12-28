import "server-only";
import { generateText, Output, streamText, type JSONSchema7, type ModelMessage } from "ai";
import { z } from "zod";
import type { AiClient, ModelKind } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { correctionRequest, jsonOnly, type Prompt } from "@/lib/ai/prompts";
import { rejectsResponseFormat, rejectsStream, toAiError } from "@/lib/ai/provider-errors";

/** For the whole task including fallback and correction. */
const TIMEOUT_MS: Record<ModelKind, number> = { vision: 45_000, text: 20_000 };
/** Generous because reasoning models spend part of it before the first visible character. */
const MAX_OUTPUT_TOKENS = 4_000;

export type ModelRequest = {
  client: AiClient;
  kind: ModelKind;
  prompt: Prompt;
  /** JPEG, already reduced by prepareImage. Several belong together, in this order. */
  image?: Buffer | Buffer[];
  timeoutMs?: number;
  maxOutputTokens?: number;
  /** Ends the call when the person gives up. */
  signal?: AbortSignal;
};

type Usage = { inputTokens?: number; outputTokens?: number };
type Answer = { text: string; usage: Usage; /** Until the first character, if the answer was read while it was written. */ firstTextMs?: number };

/** Counts the tokens and notes how long the provider took. The line in the log names no person and nothing of the question. */
async function measured({ client, kind }: ModelRequest, ask: () => Promise<Answer>): Promise<string> {
  const started = performance.now();
  const note = (more: object) => console.info("ai answer", { model: client.modelName(kind), ms: Math.round(performance.now() - started), ...more });
  let answer: Answer;
  try {
    answer = await ask();
  } catch (error) {
    note({ failed: toAiError(error).code });
    throw error;
  }
  const { text, usage, firstTextMs } = answer;
  note({ firstTextMs, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
  await client.onUsage?.(usage.inputTokens ?? 0, usage.outputTokens ?? 0);
  return text;
}

function firstMessage({ prompt, image }: ModelRequest): ModelMessage {
  return {
    role: "user",
    content: [
      { type: "text", text: prompt.data },
      ...[image ?? []].flat().map((data) => ({ type: "file" as const, mediaType: "image/jpeg", data })),
    ],
  };
}

const settings = (request: ModelRequest) => ({
  model: request.client.model(request.kind),
  maxRetries: 0,
  maxOutputTokens: request.maxOutputTokens ?? MAX_OUTPUT_TOKENS,
  abortSignal: AbortSignal.any([AbortSignal.timeout(request.timeoutMs ?? TIMEOUT_MS[request.kind]), ...(request.signal ? [request.signal] : [])]),
});

export async function generatePlain(request: ModelRequest): Promise<string> {
  try {
    const text = await measured(request, () => generateText({
      ...settings(request),
      instructions: request.prompt.instructions,
      messages: [firstMessage(request)],
    }));
    return text.trim();
  } catch (error) {
    throw toAiError(error, !!request.image);
  }
}

/** The input side of a schema in the strict dialect: every property required, nothing extra. */
function wireSchema(schema: z.ZodType): JSONSchema7 {
  return z.toJSONSchema(schema, {
    io: "input",
    target: "draft-7",
    override: ({ jsonSchema }) => {
      delete jsonSchema.default;
      if (jsonSchema.type === "object") {
        jsonSchema.additionalProperties = false;
        jsonSchema.required = Object.keys(jsonSchema.properties ?? {});
      }
    },
  }) as JSONSchema7;
}

/** Finds the object in answers wrapped in a code fence, an introduction or a visible train of thought. */
export function parseJson(text: string): unknown {
  const answer = text.replace(/<think>[\s\S]*?<\/think>/g, "");
  try {
    return JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
  } catch {
    return undefined;
  }
}

/** The objects of the list `name` in an answer that is still being written, as far as they are finished. */
export function finishedItems(text: string, name: string): unknown[] {
  const answer = text.replace(/<think>[\s\S]*?(<\/think>|$)/g, "");
  const items: unknown[] = [];
  const key = answer.indexOf(`"${name}"`);
  let [depth, start, quoted] = [0, 0, false];
  for (let i = key < 0 ? -1 : answer.indexOf("[", key); i >= 0 && i < answer.length; i++) {
    const c = answer[i];
    if (quoted) {
      if (c === "\\") i++; else if (c === '"') quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === "{" || c === "[") {
      if (depth++ === 1) start = i;
    } else if (c === "}" || c === "]") {
      if (--depth === 0) break;
      if (depth === 1) items.push(parseJson(answer.slice(start, i + 1)));
    }
  }
  return items;
}

/** Items of one list in the answer, told one by one while the model still writes. A repeated question starts from the front again. */
type Each = { of: string; tell: (item: unknown) => void };
async function readWhileWritten(options: Parameters<typeof streamText>[0], { of, tell }: Each): Promise<Answer> {
  const started = performance.now();
  const answer: Answer = { text: "", usage: {} };
  let told = 0;
  // Without this handler the SDK prints the error, and with it the question.
  for await (const part of streamText({ ...options, onError: () => {} }).stream) {
    if (part.type === "error") throw part.error;
    if (part.type === "abort") throw new AiError("timeout");
    if (part.type === "finish") answer.usage = part.totalUsage;
    if (part.type !== "text-delta") continue;
    answer.firstTextMs ??= Math.round(performance.now() - started);
    answer.text += part.text;
    if (!part.text.includes("}")) continue;
    const items = finishedItems(answer.text, of);
    for (; told < items.length; told++) tell(items[told]);
  }
  return answer;
}

/**
 * JSON-schema mode first, plain JSON when the server refuses it, and at most one correction overall. With `each` the answer is
 * read while it is written; a server that refuses this is asked again without.
 */
export async function generateStructured<T>(request: ModelRequest & { schema: z.ZodType<T>; each?: Each }): Promise<T> {
  const schema = wireSchema(request.schema);
  const schemaText = JSON.stringify(schema);
  const messages = [firstMessage(request)];
  const shared = settings(request);
  let { each } = request;
  let schemaMode = true;
  let corrected = false;
  for (;;) {
    let text: string;
    try {
      const { instructions } = request.prompt;
      const options = {
        ...shared,
        instructions: schemaMode ? instructions : `${instructions}\n\n${jsonOnly(schemaText)}`,
        messages,
        // Plain text output with a JSON response format: parsing stays here, where the one correction is counted.
        output: schemaMode
          ? { ...Output.text(), responseFormat: Promise.resolve({ type: "json" as const, schema }) }
          : Output.text(),
      };
      text = await measured(request, () => (each ? readWhileWritten({ ...options, model: request.client.streaming(request.kind) }, each) : generateText(options)));
    } catch (error) {
      // Some servers do not say what they refuse. The stream is the last suspect, so everything else gets a new chance without it.
      if (each && (rejectsStream(error) || (!schemaMode && rejectsResponseFormat(error, !!request.image)))) {
        each = undefined;
        schemaMode = true;
        continue;
      }
      if (schemaMode && rejectsResponseFormat(error, !!request.image)) {
        schemaMode = false;
        continue;
      }
      throw toAiError(error, !!request.image);
    }
    const result = request.schema.safeParse(parseJson(text));
    if (result.success) return result.data;
    if (corrected) throw new AiError("invalid_output");
    corrected = true;
    const problems = result.error.issues.slice(0, 10).map((issue) => `${issue.path.join(".") || "answer"}: ${issue.message}`);
    messages.push(
      { role: "assistant", content: text.slice(0, 8_000) || "(empty)" },
      { role: "user", content: correctionRequest(problems, schemaText) },
    );
  }
}
