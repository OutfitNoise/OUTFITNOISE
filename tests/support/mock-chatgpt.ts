/**
 * Plays OpenAI for a ChatGPT plan: the sign-in with its rules, and /v1/responses, which only answers as a stream.
 * It is strict where OpenAI is strict, so that a request that would be refused there is refused here too.
 */
import { createHash, randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { exportJWK, generateKeyPair, SignJWT } from "jose";
import { answerFor } from "./mock-provider";

const CALLBACK = "http://127.0.0.1:14551/auth/callback";
const RESOURCE = "https://api.openai.com/v1";
/** What the plan does not accept, from the documentation of OpenAI. */
const REFUSED_FIELDS = ["background", "conversation", "max_output_tokens", "max_tool_calls", "metadata", "moderation", "previous_response_id", "prompt", "safety_identifier", "temperature", "top_p", "truncation", "user"];

export type Answering = "ok" | "limit" | "limit_midway" | "breaks_off" | "incomplete" | "not_eligible" | "unavailable" | "whole" | "invalid_json" | "typed";
type Grant = { clientId: string; challenge: string; nonce: string; scope: string; subject: string };

export async function startMockChatGpt({ port = 0, host = "127.0.0.1", publicHost = host }: { port?: number; host?: string; publicHost?: string } = {}) {
  const { privateKey, publicKey } = await generateKeyPair("RS256");
  const jwk = { ...(await exportJWK(publicKey)), kid: "mock", alg: "RS256", use: "sig" };
  const codes = new Map<string, Grant>();
  /** Refresh token to its grant. A used or revoked one is gone. */
  const refreshable = new Map<string, Grant>();
  const used = new Set<string>();
  let valid = new Set<string>();
  const state = {
    answering: "ok" as Answering, /** Seconds until an access token ends. */ expiresIn: 3600, /** Status of the token address; 200 answers normally. */ tokenStatus: 200, revokeStatus: 200,
    /** Changes the identity proof before it is signed. */ claims: {} as Record<string, unknown>, tokenDelayMs: 0, modelsStatus: 200,
    /** With "bare" the search tool takes no settings, as if OpenAI allowed a plan no more than its documentation names. */
    searchTool: "full" as "full" | "bare",
    /** What a search answers. */ search: [
      { type: "web_search_call", action: { type: "search", sources: [{ type: "url", url: "https://shop.example/hoodie" }] } },
      { type: "message", content: [{ type: "output_text", text: '{"products":[{"url":"https://shop.example/hoodie","name":"Hoodie","brand":null,"color":null}]}', annotations: [] }] },
    ] as unknown[],
  };
  const calls: { path: string; form?: Record<string, string>; body?: Record<string, unknown>; authorization?: string }[] = [];

  const json = (response: ServerResponse, status: number, value: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
  const issue = async (grant: Grant) => {
    const [access, refresh] = [`access-${randomUUID()}`, `refresh-${randomUUID()}`];
    valid.add(access);
    refreshable.set(refresh, grant);
    const now = Math.floor(Date.now() / 1000);
    const idToken = await new SignJWT({ iss: base(), aud: grant.clientId, sub: grant.subject, nonce: grant.nonce, email: "person@account.example", iat: now, exp: now + 600, ...state.claims }).setProtectedHeader({ alg: "RS256", kid: "mock" }).sign(privateKey);
    return { access_token: access, refresh_token: refresh, id_token: idToken, token_type: "Bearer", expires_in: state.expiresIn, earliest_refresh_at: now, scope: grant.scope };
  };

  async function token(form: Record<string, string>, response: ServerResponse) {
    await sleep(state.tokenDelayMs);
    if (state.tokenStatus !== 200) return json(response, state.tokenStatus, { error: "temporarily_unavailable" });
    if (form.resource !== RESOURCE || form.client_secret) return json(response, 400, { error: "invalid_request" });
    if (form.grant_type === "authorization_code") {
      const grant = codes.get(form.code);
      codes.delete(form.code);
      const fits = grant && grant.clientId === form.client_id && form.redirect_uri === CALLBACK && createHash("sha256").update(form.code_verifier ?? "").digest("base64url") === grant.challenge;
      return fits ? json(response, 200, await issue(grant)) : json(response, 400, { error: "invalid_grant" });
    }
    const grant = refreshable.get(form.refresh_token);
    if (!grant || grant.clientId !== form.client_id) return json(response, 400, { error: { code: used.has(form.refresh_token) ? "refresh_token_reused" : "invalid_grant" } });
    refreshable.delete(form.refresh_token);
    used.add(form.refresh_token);
    return json(response, 200, await issue(grant));
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  async function respond(body: any, response: ServerResponse) {
    const refusal = (status: number, code: string) => json(response, status, { error: { code, message: `Refused: ${JSON.stringify(body.input).slice(0, 200)}` } });
    if (state.answering === "limit") return refusal(429, "subscription_sharing_usage_limit_exceeded");
    if (state.answering === "not_eligible") return refusal(403, "subscription_sharing_user_not_eligible");
    if (state.answering === "unavailable") return refusal(503, "subscription_sharing_usage_unavailable");
    const wrong = REFUSED_FIELDS.find((field) => field in body) ?? (body.store !== false ? "store" : body.stream !== true ? "stream" : !Array.isArray(body.input) || body.input.some((m: { role: string }) => m.role === "system") ? "input" : null);
    if (wrong) return json(response, 400, { detail: `Unsupported parameter: ${wrong}` });
    // Asked like any other provider, so that both give the same answers.
    const asChat = { messages: body.input.map((m: { role: string; content: { type: string; text?: string }[] }) => ({ role: m.role, content: m.content.map((part) => (part.type === "input_image" ? { type: "image_url" } : { type: "text", text: part.text })) })) };
    const hasImage = JSON.stringify(body.input).includes('"input_image"');
    const content = state.answering === "invalid_json" ? "Gern! {kaputt" : answerFor(asChat, hasImage, "ok");
    const [tool, ...more] = body.tools ?? [];
    if (tool && (tool.type !== "web_search" || more.length || (state.searchTool === "bare" && (Object.keys(tool).length > 1 || "tool_choice" in body || "include" in body)))) return json(response, 400, { detail: "Unsupported parameter: tools" });
    if (state.answering === "whole") return json(response, 200, { status: "completed" });
    // The real one does not say that it is a stream (seen on 2026-12-30). "typed" is in case that it does one day.
    response.writeHead(200, state.answering === "typed" ? { "content-type": "text/event-stream; charset=utf-8" } : {});
    const event = (type: string, more: object = {}) => response.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...more })}\n\n`);
    event("response.created", { response: { status: "in_progress", instructions: body.instructions } });
    if (tool) {
      for (const [output_index, item] of state.search.entries()) event("response.output_item.done", { output_index, item });
      // The real one leaves the parts out of the last event.
      event("response.completed", { response: { status: "completed", output: [], usage: { input_tokens: 10_700, output_tokens: 470 } } });
      return void response.end();
    }
    const parts = content.match(/[^]{1,40}/g) ?? [];
    for (const [i, delta] of parts.entries()) {
      event("response.output_text.delta", { delta });
      if (i < 1) continue;
      if (state.answering === "breaks_off") return void setTimeout(() => response.destroy(), 30);
      if (state.answering === "limit_midway") return void (event("response.failed", { response: { status: "failed", error: { code: "subscription_sharing_usage_limit_exceeded", message: "…" } } }), response.end());
    }
    if (state.answering === "incomplete") return void (event("response.incomplete", { response: { incomplete_details: { reason: "max_output_tokens" } } }), response.end());
    event("response.completed", { response: { status: "completed", usage: { input_tokens: 700, output_tokens: 90 } } });
    response.end();
  }

  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString("utf8");
    const path = request.url ?? "/";
    const { authorization } = request.headers;
    if (path === "/.well-known/jwks.json") return json(response, 200, { keys: [jwk] });
    if (path.startsWith("/api/accounts/oauth/")) {
      const form = Object.fromEntries(new URLSearchParams(raw));
      calls.push({ path, form });
      if (path.endsWith("/token")) return token(form, response);
      if (state.revokeStatus !== 200) return json(response, state.revokeStatus, {});
      refreshable.delete(form.token);
      return response.writeHead(200).end();
    }
    const body = raw ? JSON.parse(raw) : undefined;
    calls.push({ path, body, authorization });
    if (!valid.has(authorization?.replace("Bearer ", "") ?? "")) return json(response, 401, { detail: "Could not validate the token." });
    if (path === "/v1/models") {
      if (state.modelsStatus !== 200) return json(response, state.modelsStatus, { detail: "Try later." });
      return json(response, 200, { models: [
        { slug: "plan-new", display_name: "Plan New", visibility: "list", input_modalities: ["text", "image"] }, { slug: "plan-hidden", visibility: "hide", input_modalities: ["text", "image"] },
        { slug: "plan-words", visibility: "list", input_modalities: ["text"] }, { slug: "plan-old", visibility: "list", input_modalities: ["text", "image"] },
      ] });
    }
    if (path === "/v1/responses") return respond(body, response);
    return json(response, 404, { detail: "Not Found" });
  };
  const server = createServer((request, response) => void handle(request, response).catch(() => response.destroy()));
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  const base = () => `http://${publicHost}:${(server.address() as AddressInfo).port}`;

  return {
    authUrl: base(), apiUrl: `${base()}/v1`, state, calls,
    /** What the person does in the browser: allows the access and copies the address of the error page. */
    allow(authorizeUrl: string, { subject = "account-1", scope, error }: { subject?: string; scope?: string; error?: string } = {}): string {
      const { searchParams: asked } = new URL(authorizeUrl);
      const answer = new URL(CALLBACK);
      answer.searchParams.set("state", asked.get("state")!);
      if (error) {
        answer.searchParams.set("error", error);
        return answer.href;
      }
      const first = asked.get("client_id") === "dynamic_agent_client";
      const clientId = first ? `oaiapp_${randomUUID().replaceAll("-", "")}` : asked.get("client_id")!;
      const code = randomUUID();
      codes.set(code, { clientId, challenge: asked.get("code_challenge")!, nonce: asked.get("nonce")!, scope: scope ?? asked.get("scope")!, subject });
      answer.searchParams.set("code", code);
      if (first) answer.searchParams.set("client_id", clientId);
      return answer.href;
    },
    /** OpenAI ends the access from its side: at once, or so that not even a renewal works. */
    endAccess({ forGood = false } = {}) {
      valid = new Set();
      if (forGood) refreshable.clear();
    },
    open: () => refreshable.size,
    tokenCalls: (grant: string) => calls.filter((c) => c.form?.grant_type === grant).length,
    async close() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
export type MockChatGpt = Awaited<ReturnType<typeof startMockChatGpt>>;
