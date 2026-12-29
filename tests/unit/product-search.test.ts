import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { translatorFor } from "@/i18n/translator";
import { createAiClient } from "@/lib/ai/client";
import { canSearch, searchDialect } from "@/lib/ai/search-dialect";
import { searchWeb } from "@/lib/ai/web-search";
import { ranked, searchWords as wordsFor } from "@/lib/domain/product-search";
import { withoutTracking } from "@/lib/domain/shop-url";
import { startMockProvider, type MockProvider } from "@/tests/support/mock-provider";
import { openPolicy } from "./ai/open-policy";

const searchWords = (g: Parameters<typeof wordsFor>[1], locale: "de" | "en" = "de") => wordsFor(translatorFor(locale), g);

describe("searchWords", () => {
  const hoodie = { brand: "Bandshop", lettering: "CURSED", detail: "weißer Rückenprint", subcategory: "Hoodie", colorName: "black", category: "top" as const };
  it("puts what identifies a garment first and says nothing twice", () => {
    expect(searchWords(hoodie)).toBe("Bandshop CURSED Hoodie schwarz weißer Rückenprint");
    expect(searchWords({ ...hoodie, name: "Hoodie Cursed Schwarz", product: { sku: "H-S" } })).toBe("Bandshop Hoodie Cursed Schwarz weißer Rückenprint H-S");
  });
  it("speaks the language of the person", () => {
    expect(searchWords({ ...hoodie, detail: null }, "en")).toBe("Bandshop CURSED Hoodie black");
  });
  it("falls back to the kind of garment and stays short", () => {
    expect(searchWords({ brand: null, lettering: null, detail: "Rundhals", subcategory: null, colorName: "red", category: "shoes" })).toBe("Schuhe rot");
    expect(searchWords({ ...hoodie, detail: "ein langes Wort ".repeat(3) + Array.from({ length: 60 }, (_, i) => `wort${i}`).join(" ") }).length).toBeLessThanOrEqual(120);
  });
});

it("ranks by likeness and hides what is something else", () => {
  const list = [{ n: 1, match: null }, { n: 2, match: "different" as const }, { n: 3, match: "possible" as const }, { n: 4, match: "same" as const }, { n: 5, match: null }];
  expect(ranked(list).map((c) => c.n)).toEqual([4, 3, 1, 5]);
});

it("removes only tracking from a link", () => {
  expect(withoutTracking("https://shop.example/p?farbe=rot&utm_source=openai&gclid=1")).toBe("https://shop.example/p?farbe=rot");
});

it("offers the search only for the real addresses of the two providers and for a ChatGPT plan", () => {
  expect(searchDialect("https://api.openai.com/v1")).toBe("openai");
  expect(searchDialect("https://openrouter.ai/api/v1")).toBe("openrouter");
  for (const other of ["https://api.openai.com.example/v1", "https://example/api.openai.com", "http://192.168.1.5:11434/v1", "kein Link"]) expect(searchDialect(other)).toBeNull();
  expect(canSearch(null)).toBe(false);
  const plan = { access: "chatgpt" as const, baseUrl: "http://anywhere/v1", textModel: "t", productSearch: true };
  expect([canSearch(plan), canSearch({ ...plan, productSearch: false }), canSearch({ ...plan, textModel: "" }), canSearch({ ...plan, access: "key" })]).toEqual([true, false, false, false]);
});

describe("searchWeb", () => {
  const SECRET = "sk-test-search-0123456789";
  let mock: MockProvider;
  beforeAll(async () => { mock = await startMockProvider(); });
  afterAll(() => mock.close());
  beforeEach(() => mock.setMode("ok"));
  const used: (number | undefined)[][] = [];
  const ask = (dialect: "openai" | "openrouter") => {
    used.length = 0;
    const client = createAiClient({ baseUrl: mock.baseUrl, visionModel: "", textModel: "mock-text", imageModel: "", apiKey: SECRET }, openPolicy);
    return searchWeb({ ...client, onUsage: async (...numbers) => { used.push(numbers); } }, dialect, { instructions: "Regeln", data: "Bandshop Hoodie" }, "AT");
  };
  const page = "https://shop.example/hoodie";
  const message = { type: "message", content: [{ type: "output_text", text: '{"products":[]}', annotations: [{ type: "url_citation", url: page, title: "Hoodie" }, { type: "other", url: "https://no.example" }] }] };

  it("reads pages and pictures the OpenAI tool names, counts searches, and stores nothing there", async () => {
    mock.setSearch({ output: [
      { type: "web_search_call", action: { type: "search", sources: [{ type: "url", url: page }] }, results: [{ type: "image_result", image_url: "https://cdn.example/a.jpg", source_website_url: page }, { type: "image_result" }] },
      { type: "web_search_call", action: { type: "open_page", url: page } }, message,
    ] });
    expect(await ask("openai")).toEqual({ text: '{"products":[]}', sources: [{ url: page, title: null }, { url: page, title: "Hoodie" }], images: [{ imageUrl: "https://cdn.example/a.jpg", pageUrl: page }], searches: 1 });
    const [{ body, path, headers }] = mock.requests;
    expect(path).toBe("/v1/responses");
    expect(headers.authorization).toBe(`Bearer ${SECRET}`);
    expect(body).toMatchObject({ store: false, tool_choice: "required", max_tool_calls: 3, tools: [{ type: "web_search", user_location: { country: "AT" } }] });
    expect(used).toEqual([[900, 50, 1]]);
  });
  it("asks once more without pictures when the model has none", async () => {
    mock.setMode("images_unsupported");
    mock.setSearch({ output: [message] });
    await ask("openai");
    expect(mock.requests.map((r) => "search_content_types" in r.body.tools[0])).toEqual([true, false]);
  });
  it("speaks OpenRouter's wording and takes its number of searches", async () => {
    mock.setSearch({ output: [message], usage: { input_tokens: 10, output_tokens: 5, server_tool_use_details: { web_search_requests: 2 } } });
    expect((await ask("openrouter")).searches).toBe(2);
    expect(mock.requests[0].body.tools).toEqual([expect.objectContaining({ type: "openrouter:web_search", parameters: expect.objectContaining({ max_uses: 3 }) })]);
    expect(used).toEqual([[10, 5, 2]]);
  });
  it("does not take an answer from memory for a search", async () => {
    mock.setSearch({ output: [{ type: "message", content: [{ type: "output_text", text: `{"products":[{"url":"${page}"}]}` }] }] });
    await expect(ask("openai")).rejects.toMatchObject({ code: "search_unsupported" });
  });
  it.each([["401", "unauthorized"], ["429", "rate_limited"]] as const)("reports %s without the key", async (mode, code) => {
    mock.setMode(mode);
    const error = await ask("openai").catch((e: unknown) => e);
    expect(error).toHaveProperty("code", code);
    expect(JSON.stringify(error) + String(error)).not.toContain(SECRET);
  });
});
