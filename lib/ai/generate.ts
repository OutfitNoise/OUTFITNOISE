import "server-only";
import { generateText, Output, type JSONSchema7, type ModelMessage } from "ai";
import { z } from "zod";
import type { AiClient, ModelKind } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import { correctionRequest, jsonOnly, type Prompt } from "@/lib/ai/prompts";
import { rejectsResponseFormat, toAiError } from "@/lib/ai/provider-errors";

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

const count = ({ client }: ModelRequest, usage: { inputTokens?: number; outputTokens?: number }) =>
  client.onUsage?.(usage.inputTokens ?? 0, usage.outputTokens ?? 0);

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
    const { text, usage } = await generateText({
      ...settings(request),
      instructions: request.prompt.instructions,
      messages: [firstMessage(request)],
    });
    await count(request, usage);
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

/** JSON-schema mode first, plain JSON when the server refuses it, and at most one correction overall. */
export async function generateStructured<T>(request: ModelRequest & { schema: z.ZodType<T> }): Promise<T> {
  const schema = wireSchema(request.schema);
  const schemaText = JSON.stringify(schema);
  const messages = [firstMessage(request)];
  const shared = settings(request);
  let schemaMode = true;
  let corrected = false;
  for (;;) {
    let text: string;
    try {
      const { instructions } = request.prompt;
      const answer = await generateText({
        ...shared,
        instructions: schemaMode ? instructions : `${instructions}\n\n${jsonOnly(schemaText)}`,
        messages,
        // Plain text output with a JSON response format: parsing stays here, where the one correction is counted.
        output: schemaMode
          ? { ...Output.text(), responseFormat: Promise.resolve({ type: "json" as const, schema }) }
          : Output.text(),
      });
      text = answer.text;
      await count(request, answer.usage);
    } catch (error) {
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
