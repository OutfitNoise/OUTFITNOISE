import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { productionPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { planToken } from "@/lib/ai/chatgpt";
import { fromPlanAnswer, toPlanRequest } from "@/lib/ai/chatgpt-wire";
import { loadProviderAccess, readAiSetup, type AiAccess, type ProviderAccess } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { recordTokens } from "@/lib/ai/limits";
import { assertProviderUrl, createSafeFetch, isEvents } from "@/lib/ai/safe-fetch";
import { searchDialect, type SearchDialect } from "@/lib/ai/search-dialect";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

export type ModelKind = "vision" | "text";
export type AiClient = {
  baseUrl: string;
  /** How this provider searches the web and, except for a ChatGPT plan, edits pictures. Null: it does neither. */
  dialect: SearchDialect | null;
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
    dialect: searchDialect(access.baseUrl),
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

/** Events repeat the question and wrap every few letters, so an answer is many times larger than its text. */
const PLAN_BYTES = 16 * 1024 * 1024;

/** The person's own ChatGPT plan. `token` gives a valid one and, told which one was rejected, a new one. */
export function createPlanClient(access: { baseUrl: string; visionModel: string; textModel: string; token: (rejected?: string) => Promise<string> }, policy: AddressPolicy = productionPolicy()): AiClient {
  const { baseUrl, token } = access;
  const send = createSafeFetch(policy, { events: true, maxBytes: PLAN_BYTES });
  const ask = async (path: string, init: { method?: string; body?: string; signal?: AbortSignal | null } = {}) => {
    const withToken = (value: string) => send(`${baseUrl}${path}`, { ...init, headers: { accept: "application/json, text/event-stream", "content-type": "application/json", authorization: `Bearer ${value}` } });
    const first = await token();
    const response = await withToken(first);
    // Refused before any answer: the token may have ended early, so a new one gets one more chance.
    return response.status === 401 ? withToken(await token(first)) : response;
  };
  const provider = createOpenAICompatible({
    name: "provider", baseURL: baseUrl, supportsStructuredOutputs: true, includeUsage: true,
    fetch: async (_, init) => {
      const question = JSON.parse(init!.body as string);
      const response = await ask("/responses", { method: "POST", body: JSON.stringify(toPlanRequest(question)), signal: init!.signal });
      return fromPlanAnswer(response, { stream: question.stream, sentImage: (init!.body as string).includes('"image_url"') });
    },
  });
  const modelName = (kind: ModelKind | "image") => {
    const name = { vision: access.visionModel, text: access.textModel, image: "" }[kind];
    if (!name) throw new AiError("not_configured");
    return name;
  };
  const post = (path: string, body: unknown, signal: AbortSignal) => ask(path, { method: "POST", body: JSON.stringify(body), signal });
  const model = (kind: ModelKind) => provider(modelName(kind));
  return { baseUrl, dialect: "chatgpt", modelName, model, streaming: model, post, postForPicture: post, get: (path) => ask(path) };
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

/**
 * `userId` must come from the verified session or an authorised job. The transaction ends before any network call.
 * `way` is only for the settings, which also test the way that is not in use.
 */
export async function getUserAiClient(userId: string, way?: AiAccess): Promise<AiClient> {
  const onUsage: AiClient["onUsage"] = (input, output, searches) => recordTokens(userId, input, output, searches);
  const { chatgpt, access } = await runAsUser(userId, async (tx) => {
    const setup = await readAiSetup(tx, userId);
    return (way ?? setup.access) === "chatgpt" ? { chatgpt: setup.chatgpt } : { access: await loadProviderAccess(tx, userId) };
  });
  if (chatgpt && chatgpt.state !== "disconnected") {
    return { ...createPlanClient({ ...chatgpt, baseUrl: env().chatgpt.apiUrl, token: (rejected) => planToken(userId, rejected) }), onUsage };
  }
  if (!access) throw new AiError("not_configured");
  if (!access.apiKey && defaultProviderOffer()?.baseUrl === access.baseUrl) {
    access.apiKey = env().defaultAi!.apiKey || null;
  }
  return { ...createAiClient(access), onUsage };
}
