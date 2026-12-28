import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { productionPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { loadProviderAccess, type ProviderAccess } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { recordTokens } from "@/lib/ai/limits";
import { assertProviderUrl, createSafeFetch, isEvents } from "@/lib/ai/safe-fetch";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

export type ModelKind = "vision" | "text";
export type AiClient = {
  baseUrl: string;
  /** Throws not_configured when the user left this model empty. */
  model(kind: ModelKind): LanguageModel;
  /** The same model for an answer that is read while it is being written. */
  streaming(kind: ModelKind): LanguageModel;
  /** Same rules as `model`, for requests the SDK does not cover. */
  modelName(kind: ModelKind | "image"): string;
  post(path: string, body: unknown, signal: AbortSignal): Promise<Response>;
  /** Like `post`, but the answer may be as large and as slow as a picture. */
  postForPicture(path: string, body: unknown, signal: AbortSignal): Promise<Response>;
  /** GET below the base URL with the user's key. */
  get(path: string): Promise<Response>;
  /** Told after every answer how many tokens and web searches the provider counted. */
  onUsage?(input: number, output: number, searches?: number): Promise<void>;
};

/** Some servers ignore the wish for a stream and answer in one piece. That answer is paid for, so it becomes a stream of one event. */
async function asEvents(response: Response): Promise<Response> {
  if (!response.ok || isEvents(response.headers.get("content-type"))) return response;
  const whole = (await response.json().catch(() => null)) as { choices?: { message?: { content?: unknown } }[]; usage?: unknown } | null;
  const content = whole?.choices?.[0]?.message?.content;
  const event = { choices: [{ index: 0, delta: { content: typeof content === "string" ? content : "" }, finish_reason: "stop" }], usage: whole?.usage };
  return new Response(`data: ${JSON.stringify(event)}\n\ndata: [DONE]\n\n`, { headers: { "content-type": "text/event-stream" } });
}

export function createAiClient(access: ProviderAccess, policy: AddressPolicy = productionPolicy()): AiClient {
  const safeFetch = createSafeFetch(policy);
  const pictureFetch = createSafeFetch(policy, { maxBytes: 16 * 1024 * 1024, timeoutMs: 150_000 });
  const eventFetch = createSafeFetch(policy, { events: true });
  const providerWith = (options: { fetch: typeof safeFetch; includeUsage?: boolean }) => createOpenAICompatible({
    ...options,
    name: "provider",
    baseURL: access.baseUrl,
    apiKey: access.apiKey ?? undefined,
    supportsStructuredOutputs: true,
    // OpenAI itself rejects max_tokens for its newer models; most other servers know nothing else.
    transformRequestBody: ({ max_tokens, ...body }) =>
      new URL(access.baseUrl).hostname === "api.openai.com"
        ? { ...body, max_completion_tokens: max_tokens }
        : { ...body, max_tokens },
  });
  const provider = providerWith({ fetch: safeFetch });
  const streamingProvider = providerWith({ fetch: async (url, init) => asEvents(await eventFetch(url, init)), includeUsage: true });
  const modelName = (kind: ModelKind | "image") => {
    const name = { vision: access.visionModel, text: access.textModel, image: access.imageModel }[kind];
    if (!name) throw new AiError("not_configured");
    return name;
  };
  const authorization = access.apiKey ? { authorization: `Bearer ${access.apiKey}` } : undefined;
  const send = (ask: typeof safeFetch) => (path: string, body: unknown, signal: AbortSignal) =>
    ask(`${access.baseUrl}${path}`, { method: "POST", signal, body: JSON.stringify(body), headers: { accept: "application/json", "content-type": "application/json", ...authorization } });
  return {
    baseUrl: access.baseUrl,
    modelName,
    model: (kind) => provider(modelName(kind)),
    streaming: (kind) => streamingProvider(modelName(kind)),
    post: send(safeFetch),
    postForPicture: send(pictureFetch),
    get: (path) =>
      safeFetch(`${access.baseUrl}${path}`, {
        headers: { accept: "application/json", ...authorization },
      }),
  };
}

export type ProviderOffer = { baseUrl: string; visionModel: string; textModel: string };

/** The operator's provider as a preset. It receives nothing until the user picks and saves it. */
export function defaultProviderOffer(): ProviderOffer | null {
  const { defaultAi } = env();
  if (!defaultAi) return null;
  try {
    return {
      baseUrl: assertProviderUrl(defaultAi.baseUrl),
      visionModel: defaultAi.visionModel,
      textModel: defaultAi.textModel,
    };
  } catch (error) {
    console.error("DEFAULT_AI_BASE_URL is not usable", { code: (error as AiError).code });
    return null;
  }
}

/** `userId` must come from the verified session or an authorised job. The transaction ends before any network call. */
export async function getUserAiClient(userId: string): Promise<AiClient> {
  const access = await runAsUser(userId, (tx) => loadProviderAccess(tx, userId));
  if (!access) throw new AiError("not_configured");
  if (!access.apiKey && defaultProviderOffer()?.baseUrl === access.baseUrl) {
    access.apiKey = env().defaultAi!.apiKey || null;
  }
  return { ...createAiClient(access), onUsage: (input, output, searches) => recordTokens(userId, input, output, searches) };
}
