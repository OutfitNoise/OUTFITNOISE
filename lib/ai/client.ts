import "server-only";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import { productionPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { loadProviderAccess, type ProviderAccess } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { recordTokens } from "@/lib/ai/limits";
import { assertProviderUrl, createSafeFetch } from "@/lib/ai/safe-fetch";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

export type ModelKind = "vision" | "text";
export type AiClient = {
  baseUrl: string;
  /** Throws not_configured when the user left this model empty. */
  model(kind: ModelKind): LanguageModel;
  /** GET below the base URL with the user's key. */
  get(path: string): Promise<Response>;
  /** Told after every answer how many tokens the provider counted. */
  onUsage?(input: number, output: number): Promise<void>;
};

export function createAiClient(access: ProviderAccess, policy: AddressPolicy = productionPolicy()): AiClient {
  const safeFetch = createSafeFetch(policy);
  const provider = createOpenAICompatible({
    name: "provider",
    baseURL: access.baseUrl,
    apiKey: access.apiKey ?? undefined,
    fetch: safeFetch,
    supportsStructuredOutputs: true,
    // OpenAI itself rejects max_tokens for its newer models; most other servers know nothing else.
    transformRequestBody: ({ max_tokens, ...body }) =>
      new URL(access.baseUrl).hostname === "api.openai.com"
        ? { ...body, max_completion_tokens: max_tokens }
        : { ...body, max_tokens },
  });
  return {
    baseUrl: access.baseUrl,
    model(kind) {
      const name = kind === "vision" ? access.visionModel : access.textModel;
      if (!name) throw new AiError("not_configured");
      return provider(name);
    },
    get: (path) =>
      safeFetch(`${access.baseUrl}${path}`, {
        headers: { accept: "application/json", ...(access.apiKey && { authorization: `Bearer ${access.apiKey}` }) },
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
  return { ...createAiClient(access), onUsage: (input, output) => recordTokens(userId, input, output) };
}
