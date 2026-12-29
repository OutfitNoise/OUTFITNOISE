import "server-only";
import { codeForPlan, toPlanRequest, wholePlanAnswer } from "@/lib/ai/chatgpt-wire";
import type { AiClient } from "@/lib/ai/client";
import { AiError } from "@/lib/ai/errors";
import type { Prompt } from "@/lib/ai/prompts";
import { codeForResponse } from "@/lib/ai/provider-errors";
import type { SearchDialect } from "@/lib/ai/search-dialect";
import { SEARCH_LIMITS } from "@/lib/domain/product-search";

// https://developers.openai.com/api/docs/guides/tools-web-search
// https://openrouter.ai/docs/guides/features/server-tools/web-search

const TIMEOUT_MS = 80_000;
const MAX_OUTPUT_TOKENS = 6_000;

/** `sources` and `images` come from the search tool itself, `text` from the model. */
export type WebAnswer = { text: string; sources: { url: string; title: string | null }[]; images: { imageUrl: string; pageUrl: string }[]; searches: number };

function requestBody(dialect: SearchDialect, model: string, prompt: Prompt, country: string, withImages: boolean) {
  const user_location = { type: "approximate", country };
  const openAiTools = {
    tool_choice: "required",
    tools: [{
      type: "web_search", search_context_size: "low", user_location,
      ...(withImages && { search_content_types: ["text", "image"], image_settings: { max_results: SEARCH_LIMITS.results } }),
    }],
    include: ["web_search_call.action.sources", ...(withImages ? ["web_search_call.results"] : [])],
  };
  if (dialect === "chatgpt") {
    // A plan accepts no limit, so only the instructions say how often to search. The bare tool is all that is known to work with every plan.
    const question = toPlanRequest({ model, messages: [{ role: "system", content: prompt.instructions }, { role: "user", content: prompt.data }] });
    return { ...question, ...(withImages ? openAiTools : { tools: [{ type: "web_search" }] }) };
  }
  const shared = { model, instructions: prompt.instructions, input: prompt.data, max_output_tokens: MAX_OUTPUT_TOKENS, max_tool_calls: SEARCH_LIMITS.searches };
  if (dialect === "openrouter") {
    return { ...shared, tools: [{ type: "openrouter:web_search", parameters: { max_results: SEARCH_LIMITS.results, max_uses: SEARCH_LIMITS.searches, search_context_size: "low", user_location } }] };
  }
  return { ...shared, store: false, ...openAiTools };
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null;
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isObject) : []);
const text = (value: unknown) => (typeof value === "string" ? value : null);

function read(body: Json): WebAnswer {
  const answer: WebAnswer = { text: "", sources: [], images: [], searches: 0 };
  const source = (entry: Json) => { const url = text(entry.url); if (url) answer.sources.push({ url, title: text(entry.title) }); };
  for (const item of list(body.output)) {
    if (item.type === "message") {
      for (const part of list(item.content)) {
        answer.text += text(part.text) ?? "";
        list(part.annotations).filter((a) => a.type === "url_citation").forEach(source);
      }
    } else if (item.type === "web_search_call") {
      const action = isObject(item.action) ? item.action : {};
      if (action.type === "search") answer.searches++;
      list(action.sources).forEach(source);
      for (const result of list(item.results)) {
        const [imageUrl, pageUrl] = [text(result.image_url), text(result.source_website_url)];
        if (result.type === "image_result" && imageUrl && pageUrl) answer.images.push({ imageUrl, pageUrl });
      }
    }
  }
  const details = isObject(body.usage) && isObject(body.usage.server_tool_use_details) ? body.usage.server_tool_use_details : {};
  if (typeof details.web_search_requests === "number") answer.searches = details.web_search_requests;
  return answer;
}

/** One request. Inside it the provider searches at most SEARCH_LIMITS.searches times, a ChatGPT plan as often as it likes. */
export async function searchWeb(client: AiClient, dialect: SearchDialect, prompt: Prompt, country: string): Promise<WebAnswer> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const ask = (withImages: boolean) => client.post("/responses", requestBody(dialect, client.modelName("text"), prompt, country, withImages), signal);
  let response = await ask(true);
  // Not every model offers picture results; the pages themselves have pictures too.
  if (response.status === 400 && dialect !== "openrouter") response = await ask(false);
  if (!response.ok) {
    const code = (dialect === "chatgpt" ? codeForPlan : codeForResponse)(response.status, await response.text(), false);
    throw new AiError(code === "provider_error" && response.status < 500 ? "search_unsupported" : code);
  }
  const body: unknown = dialect === "chatgpt" ? await wholePlanAnswer(response) : await response.json().catch(() => null);
  if (!isObject(body)) throw new AiError("invalid_output");
  const answer = read(body);
  const usage = isObject(body.usage) ? body.usage : {};
  await client.onUsage?.(Number(usage.input_tokens) || 0, Number(usage.output_tokens) || 0, answer.searches);
  // An answer from memory is no search result.
  if (!answer.searches && !answer.sources.length) throw new AiError("search_unsupported");
  return answer;
}
