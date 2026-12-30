import "server-only";
import { AiError, type AiErrorCode } from "@/lib/ai/errors";
import { codeForResponse } from "@/lib/ai/provider-errors";

/**
 * A ChatGPT plan answers only on /responses and only as a stream, everything else in the app speaks /chat/completions. This file
 * translates both ways, so that prompts, schemas and the reading of answers stay the same for every provider.
 */

type ChatPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
type ChatRequest = {
  model: string;
  messages: { role: "system" | "user" | "assistant"; content: string | ChatPart[] }[];
  response_format?: { type: string; json_schema?: { name: string; schema: unknown } };
  stream?: boolean;
};

function inputPart(role: "user" | "assistant", part: ChatPart) {
  if (part.type === "image_url") return { type: "input_image", image_url: part.image_url.url };
  return { type: role === "assistant" ? "output_text" : "input_text", text: part.text };
}

/** Only fields the plan accepts. It refuses the whole request for a limit of tokens, a temperature or a system message. */
export function toPlanRequest({ model, messages, response_format }: ChatRequest) {
  const text = (content: string | ChatPart[]) => (typeof content === "string" ? content : content.map((part) => (part.type === "text" ? part.text : "")).join("\n"));
  const schema = response_format?.json_schema;
  return {
    model,
    instructions: messages.filter((m) => m.role === "system").map((m) => text(m.content)).join("\n\n"),
    input: messages.flatMap(({ role, content }) => (role === "system" ? [] : [{ role, content: (typeof content === "string" ? [{ type: "text" as const, text: content }] : content).map((part) => inputPart(role, part)) }])),
    ...(schema && { text: { format: { type: "json_schema", name: schema.name, strict: true, schema: schema.schema } } }),
    store: false,
    stream: true,
  };
}

/**
 * For the operator, when nobody can tell the person more than "an error": status, and names that OpenAI gives. The rest of the
 * answer may repeat the question, so it is never logged.
 */
function planError(status: number, body: string, sentImage: boolean, type: string | null, code = codeForPlan(status, body, sentImage)): AiError {
  const name = (pattern: RegExp) => pattern.exec(body)?.[1];
  if (code === "provider_error") {
    console.warn("chatgpt plan did not answer", { status, type, reason: name(/"code"\s*:\s*"([a-z0-9_]{1,80})"/), field: name(/"param"\s*:\s*"([a-z0-9_.[\]]{1,80})"/i) ?? name(/Unsupported parameter:? '?([a-z_.]{1,60})/i) });
  }
  return new AiError(code);
}

/** The name of the error is the only thing taken from the answer. The rest may repeat the question. */
export function codeForPlan(status: number, body: string, sentImage: boolean): AiErrorCode {
  const name = /"code"\s*:\s*"([a-z0-9_]{1,80})"/.exec(body)?.[1] ?? "";
  if (/usage_limit_exceeded$/.test(name)) return "plan_limit";
  if (/usage_unavailable$|user_unavailable$/.test(name)) return "provider_error";
  if (/invalid_user$/.test(name) || status === 401) return "plan_sign_in";
  if (/not_eligible$|route_not_supported$|^chatpass_/.test(name) || status === 403) return "plan_not_eligible";
  if (/rate_limit/.test(name)) return "rate_limited";
  if (status === 400 && (/"param"\s*:\s*"model"/.test(body) || /model (["'][^"']{1,80}["'] )?is not supported/i.test(body))) return "model_not_found";
  return codeForResponse(status, body, sentImage);
}

type PlanEvent = { type?: string; delta?: unknown; item?: unknown; response?: { output?: unknown; usage?: { input_tokens?: number; output_tokens?: number }; error?: unknown }; error?: unknown };
async function* eventsOf(body: ReadableStream<Uint8Array>): AsyncGenerator<PlanEvent> {
  let rest = "";
  for await (const piece of body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>)) {
    const lines = (rest + piece).split("\n");
    rest = lines.pop()!;
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      try {
        yield JSON.parse(line.slice(5));
      } catch {
        // "[DONE]" and the like: nothing that belongs to the answer.
      }
    }
  }
}

/** The answer is only good when the plan says that it is complete. A limit may also be reached in the middle of it. */
async function* completeAnswer(response: Response, sentImage: boolean): AsyncGenerator<PlanEvent> {
  const type = response.headers.get("content-type");
  // Not every stream names its type. What counts is whether the events come.
  for await (const event of response.body ? eventsOf(response.body) : []) {
    if (event.type === "response.incomplete") throw new AiError("invalid_output");
    if (event.type === "response.failed" || event.type === "error") throw planError(500, JSON.stringify(event.response?.error ?? event.error ?? event), sentImage, type);
    yield event;
    if (event.type === "response.completed") return;
  }
  throw planError(response.status, "", sentImage, type, "provider_error");
}

type Piece = { text: string } | { usage: { prompt_tokens: number; completion_tokens: number; total_tokens: number } };
async function* piecesOf(response: Response, sentImage: boolean): AsyncGenerator<Piece> {
  for await (const event of completeAnswer(response, sentImage)) {
    if (event.type === "response.output_text.delta" && typeof event.delta === "string") yield { text: event.delta };
    if (event.type === "response.completed") {
      const { input_tokens: sent = 0, output_tokens: received = 0 } = event.response?.usage ?? {};
      yield { usage: { prompt_tokens: sent, completion_tokens: received, total_tokens: sent + received } };
    }
  }
}

/** What /responses would have answered without a stream. The parts come one by one, and the last event may repeat them or not. */
export async function wholePlanAnswer(response: Response): Promise<{ output: unknown; usage: unknown }> {
  const parts: unknown[] = [];
  let last: PlanEvent["response"];
  for await (const event of completeAnswer(response, false)) {
    if (event.type === "response.output_item.done") parts.push(event.item);
    last = event.response;
  }
  return { output: parts.length ? parts : last?.output, usage: last?.usage };
}

/** What the plan sent, as /chat/completions would have answered: in one piece, or as a stream when `stream` asks for it. */
export async function fromPlanAnswer(response: Response, { stream = false, sentImage = false } = {}): Promise<Response> {
  if (!response.ok) throw planError(response.status, await response.text(), sentImage, response.headers.get("content-type"));
  const pieces = piecesOf(response, sentImage);
  if (!stream) {
    let [content, usage] = ["", {}];
    for await (const piece of pieces) if ("text" in piece) content += piece.text; else ({ usage } = piece);
    return Response.json({ choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }], usage });
  }
  const encoder = new TextEncoder();
  return new Response(new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = await pieces.next();
        if (done) return controller.close();
        const chunk = "text" in value ? { choices: [{ index: 0, delta: { content: value.text } }] } : { choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: value.usage };
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
      } catch (error) {
        controller.error(error);
      }
    },
    cancel: async () => void (await pieces.return(undefined)),
  }), { headers: { "content-type": "text/event-stream" } });
}
