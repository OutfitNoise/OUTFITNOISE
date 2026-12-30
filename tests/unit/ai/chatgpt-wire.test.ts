// The app speaks one language with every provider. A ChatGPT plan has its own, and it is strict.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { codeForPlan, toPlanRequest } from "@/lib/ai/chatgpt-wire";
import { createPlanClient } from "@/lib/ai/client";
import { generatePlain, generateStructured } from "@/lib/ai/generate";
import { probeImage } from "@/lib/ai/image";
import { analysisPrompt, imageProbe, looksPrompt, textProbe } from "@/lib/ai/prompts";
import { itemAnalysisSchema, looksAnswerSchema } from "@/lib/ai/schemas";
import { searchWeb } from "@/lib/ai/web-search";
import { startMockChatGpt, type Answering, type MockChatGpt } from "@/tests/support/mock-chatgpt";
import { garment } from "@/tests/support/wardrobe";
import { openPolicy } from "./open-policy";

const language = { language: "de", locale: "de-DE", responseLanguage: "German", measurementSystem: "metric", currency: "EUR" } as const;
let mock: MockChatGpt;
let image: Buffer;
let tokens: string[];
beforeAll(async () => {
  [mock, image] = await Promise.all([startMockChatGpt(), probeImage()]);
  // Two real tokens: the sign-in itself is tested in tests/db/chatgpt.test.ts.
  tokens = [];
  for (let i = 0; i < 2; i++) {
    const url = new URL("http://x/?client_id=dynamic_agent_client&state=s&nonce=n&scope=chatgpt.tokens.use.direct&code_challenge=47DEQpj8HBSa-_TImW-5JCeuQeRkm5NMpJWZG3hSuFU");
    const { code, client_id } = Object.fromEntries(new URL(mock.allow(url.href)).searchParams);
    const answer = await fetch(`${mock.authUrl}/api/accounts/oauth/token`, { method: "POST", body: new URLSearchParams({ grant_type: "authorization_code", client_id, code, code_verifier: "", redirect_uri: "http://127.0.0.1:14551/auth/callback", resource: "https://api.openai.com/v1" }) });
    tokens.push((await answer.json()).access_token);
  }
});
afterAll(() => mock.close());
beforeEach(() => { Object.assign(mock.state, { answering: "ok", searchTool: "full" }); mock.calls.length = 0; });

const client = (token: (rejected?: string) => Promise<string> = async () => tokens[0]) => createPlanClient({ baseUrl: mock.apiUrl, visionModel: "plan-new", textModel: "plan-new", token }, openPolicy);
const analyze = (use = client()) => generateStructured({ client: use, kind: "vision", prompt: analysisPrompt(language), image, schema: itemAnalysisSchema });
const pieces = [garment("a", "top"), garment("b", "pants"), garment("c", "shoes")];
const looks = (tell: (item: unknown) => void) => generateStructured({
  client: client(), kind: "text", schema: looksAnswerSchema, each: { of: "looks", most: 6, tell },
  prompt: looksPrompt({ occasion: "Büro", weather: null, wardrobe: {}, learned: [], worn: [], feedback: [], earlier: [], profile: {}, remember: [], options: pieces, commute: "walk", season: "winter", pinned: [], neverTogether: [], shown: [] }, [], language),
});

describe("a question on a ChatGPT plan", () => {
  it("carries picture and schema, and none of the fields the plan refuses", async () => {
    expect((await analyze()).color.value).toEqual({ name: "dark_green", hex: "#1f4d3a" });
    const [{ path, body, authorization }] = mock.calls;
    expect([path, authorization]).toEqual(["/v1/responses", `Bearer ${tokens[0]}`]);
    expect(body).toMatchObject({ model: "plan-new", store: false, stream: true, text: { format: { type: "json_schema", strict: true } } });
    expect(body!.instructions).toContain("JSON");
    const [{ role, content }] = body!.input as { role: string; content: { type: string; image_url?: string }[] }[];
    expect([role, content.map((part) => part.type)]).toEqual(["user", ["input_text", "input_image"]]);
    expect(content[1].image_url).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("answers in plain words too, and counts the tokens", async () => {
    const counted: number[][] = [];
    const counting = { ...client(), onUsage: async (input: number, output: number) => void counted.push([input, output]) };
    expect(await generatePlain({ client: counting, kind: "text", prompt: textProbe })).toBe("ready");
    expect(await generatePlain({ client: counting, kind: "vision", prompt: imageProbe, image })).toBe("Red");
    expect(counted).toEqual([[700, 90], [700, 90]]);
  });

  it("reads the stream too when it names its type, for every kind of question", async () => {
    mock.state.answering = "typed";
    expect(await generatePlain({ client: client(), kind: "text", prompt: textProbe })).toBe("ready");
    expect(await generatePlain({ client: client(), kind: "vision", prompt: imageProbe, image })).toBe("Red");
    const told: unknown[] = [];
    expect((await looks((item) => told.push(item))).looks).toHaveLength(told.length);
    expect((await searchWeb(client(), "chatgpt", { instructions: "Regeln", data: "Bandshop Hoodie" }, "AT")).searches).toBe(1);
  });

  it("hands over every look as soon as it is written", async () => {
    const told: unknown[] = [];
    const { looks: all } = await looks((item) => told.push(item));
    expect(told).toHaveLength(all.length);
  });

  it("repeats the conversation in the correction, with the words of the model as its own", async () => {
    mock.state.answering = "invalid_json";
    await expect(analyze()).rejects.toMatchObject({ code: "invalid_output" });
    const [, second] = mock.calls;
    expect((second.body!.input as { role: string; content: { type: string }[] }[]).map((m) => [m.role, m.content[0].type])).toEqual([["user", "input_text"], ["assistant", "output_text"], ["user", "input_text"]]);
  });

  it("asks once more with a new token when the first is refused, and only once", async () => {
    const rejected: (string | undefined)[] = [];
    await analyze(client(async (old) => { rejected.push(old); return old ? tokens[1] : "ended"; }));
    expect(rejected).toEqual([undefined, "ended"]);
    mock.calls.length = 0;
    await expect(analyze(client(async () => "ended"))).rejects.toMatchObject({ code: "plan_sign_in" });
    expect(mock.calls).toHaveLength(2);
  });

  it.each<[Answering, string]>([
    ["limit", "plan_limit"], ["limit_midway", "plan_limit"], ["breaks_off", "unreachable"], ["incomplete", "invalid_output"], ["not_eligible", "plan_not_eligible"], ["unavailable", "provider_error"], ["whole", "provider_error"],
  ])("%s becomes %s, whether the answer is read as a whole or while it is written", async (answering, code) => {
    mock.state.answering = answering;
    await expect(analyze()).rejects.toMatchObject({ name: "AiError", code });
    await expect(looks(() => {})).rejects.toMatchObject({ name: "AiError", code });
    // No second question with other settings: each one counts towards the limit of the person.
    expect(mock.calls).toHaveLength(2);
  });

  it("tells the operator why there was no answer, but nothing of the question", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const answering of ["unavailable", "whole", "limit"] as const) {
      mock.state.answering = answering;
      await expect(generatePlain({ client: client(), kind: "text", prompt: textProbe })).rejects.toThrow();
    }
    expect(warn.mock.calls.map(([, facts]) => facts)).toEqual([
      { status: 503, type: "application/json", reason: "subscription_sharing_usage_unavailable", field: undefined }, { status: 200, type: "application/json", reason: undefined, field: undefined },
    ]);
    warn.mockRestore();
  });

  it.each([
    ['{"detail":"The \'x-1\' model is not supported with a ChatGPT account."}', "model_not_found"], ['{"error":{"code":"subscription_sharing_unsupported_capability","param":"model"}}', "model_not_found"],
    ['{"error":{"code":"subscription_sharing_unsupported_capability","param":"tools"}}', "provider_error"], ['{"detail":"Unsupported parameter: top_p"}', "provider_error"],
  ])("reads the refusal %s as %s", (body, code) => {
    expect(codeForPlan(400, body, false)).toBe(code);
  });

  it("neither edits pictures nor works without a model", () => {
    expect(() => client().modelName("image")).toThrow("not_configured");
  });
});

describe("a search on a ChatGPT plan", () => {
  const counted: (number | undefined)[][] = [];
  const search = () => {
    counted.length = 0;
    return searchWeb({ ...client(), onUsage: async (...numbers) => void counted.push(numbers) }, "chatgpt", { instructions: "Regeln", data: "Bandshop Hoodie" }, "AT");
  };

  it("reads what the tool found from the stream, and sends no limit that the plan refuses", async () => {
    expect(await search()).toMatchObject({ searches: 1, sources: [{ url: "https://shop.example/hoodie", title: null }], text: expect.stringContaining('"products"') });
    const [{ path, body }] = mock.calls;
    expect(path).toBe("/v1/responses");
    expect(body).toMatchObject({ store: false, stream: true, tool_choice: "required", tools: [{ type: "web_search", user_location: { country: "AT" } }] });
    expect(counted).toEqual([[10_700, 470, 1]]);
  });

  it("asks with the bare tool when the plan refuses the settings of the search", async () => {
    mock.state.searchTool = "bare";
    expect((await search()).searches).toBe(1);
    expect(mock.calls.map(({ body }) => body!.tools)).toEqual([[expect.objectContaining({ search_context_size: "low" })], [{ type: "web_search" }]]);
    expect(mock.calls[1].body).not.toHaveProperty("include");
  });

  it.each([["limit", "plan_limit", 1], ["not_eligible", "plan_not_eligible", 1], ["whole", "provider_error", 1]] as const)("says what is wrong when the answer is %s, without asking again", async (answering, code, calls) => {
    mock.state.answering = answering;
    await expect(search()).rejects.toMatchObject({ name: "AiError", code });
    expect(mock.calls).toHaveLength(calls);
  });
});

it("puts several instructions together and leaves out a missing schema", () => {
  expect(toPlanRequest({ model: "m", messages: [{ role: "system", content: "A" }, { role: "system", content: "B" }, { role: "user", content: "C" }] })).toEqual({
    model: "m", instructions: "A\n\nB", input: [{ role: "user", content: [{ type: "input_text", text: "C" }] }], store: false, stream: true,
  });
});
