// The routes that read photos and ask an AI provider or a shop: two people, a real database and a provider that can fail.
import { randomUUID } from "node:crypto";
import { readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, type IsoDay } from "@/lib/domain/day";
import type { BagId } from "@/lib/domain/trip";
import type { WeekPart } from "@/lib/server/ai-week";
import type { WeekAnswer, WeekView } from "@/lib/server/week";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { asAdmin, createTestItem } from "../support/users";

vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
// Production can never reach loopback, where the mock provider listens.
vi.mock("@/lib/ai/address-policy", async (original) => {
  const real = await original<typeof import("@/lib/ai/address-policy")>();
  return { ...real, productionPolicy: () => ({ ...real.addressPolicy([]), isReleased: () => true, permits: () => true }) };
});
// The real functions, unless a test makes one of them answer or fail.
const { wrap } = vi.hoisted(() => ({
  wrap: (...names: string[]) => async (original: () => Promise<unknown>) => {
    const real = (await original()) as Record<string, (...args: unknown[]) => unknown>;
    return { ...real, ...Object.fromEntries(names.map((name) => [name, vi.fn(real[name])])) };
  },
}));
vi.mock("@/lib/ai/tasks", wrap("findProducts"));
vi.mock("@/lib/shop/look-up", wrap("lookUpShop", "readShop"));
vi.mock("@/lib/server/chat", wrap("converse"));
vi.mock("@/lib/server/cutout", wrap("previewCutout"));
vi.mock("@/lib/server/product-search", wrap("searchProducts"));

const { BASE, call, member, mediaOf, photo, route, upload } = await import("../support/http");
const { AI_LIMITS } = await import("@/lib/ai/limits");
const { findProducts } = await import("@/lib/ai/tasks");
const { saveAiSettings } = await import("@/lib/ai/credentials");
const { runAsUser } = await import("@/lib/db/user-transaction");
const { env } = await import("@/lib/env");
const { ChatProblem, converse } = await import("@/lib/server/chat");
const { previewCutout } = await import("@/lib/server/cutout");
const { searchProducts } = await import("@/lib/server/product-search");
const { getProfile, localDay } = await import("@/lib/server/profile");
const { changePlan, swapPiece } = await import("@/lib/server/day-commands");
const { dayView, loadDayPage } = await import("@/lib/server/day-page");
const { setAvailability } = await import("@/lib/server/items");
const { deleteEvent, reserveLook, saveEvent } = await import("@/lib/server/events");
const { createTrip, deleteTrip, loadTripPage, updateTrip } = await import("@/lib/server/trips");
const { loadWeekPage } = await import("@/lib/server/week");
const { startMockWeather } = await import("../support/mock-weather");
const { lookUpShop, readShop, ShopError } = await import("@/lib/shop/look-up");

const KEY = "words-instead-of-a-key";
type Person = Awaited<ReturnType<typeof member>>;
let mock: MockProvider;
let a: Person, b: Person, stranger: Person;
let itemA = "", itemB = "", picture: Buffer;

type Fields = Record<string, string | Buffer>;
function form(fields: Fields) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) {
    if (typeof value === "string") data.set(name, value);
    else data.set(name, new Blob([new Uint8Array(value)], { type: "image/jpeg" }), "photo.jpg");
  }
  return data;
}
const sendForm = (file: string, address: string, fields: Fields, who: Person, method = "POST") => call(route(file, method), `${BASE}/api/${address}`, { method, cookie: who.cookie, body: form(fields) });
const sendJson = (file: string, address: string, body: object | string, who: Person) =>
  call(route(file, "POST"), `${BASE}/api/${address}`, { method: "POST", cookie: who.cookie, body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json" } });
const answer = async (response: Response) => ({ status: response.status, body: await response.json() });

const question = (more: object = {}) => ({ requestKey: randomUUID(), text: "Was passt heute?", current: [], keep: [], swapId: null, ratingId: null, ...more });
const chat = (body: object | string, who = a) => sendJson("chat/route.ts", "chat", body, who);
const rate = (more: Fields = {}, who = a) => sendForm("ratings/route.ts", "ratings", { requestKey: randomUUID(), occasion: "casual", keepPhoto: "false", photo: picture, ...more }, who);
const rateAgain = (id: string, who = a, file = picture) => sendForm("ratings/[id]/compare/route.ts", `ratings/${id}/compare`, { photo: file }, who);
const scan = (more: Fields = {}, who = a) => sendForm("outfit-scan/route.ts", "outfit-scan", { photo: picture, ...more }, who);
const inspire = (more: Fields = {}, who = a) => sendForm("inspiration/route.ts", "inspiration", { photo: picture, kind: "worn", count: "2", ...more }, who);
const rebuild = (more: Fields = {}, who = a) => sendForm("recreate/route.ts", "recreate", { photo: picture, ...more }, who);
const asked = (itemId: string) => JSON.stringify([{ index: 0, crop: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 }, candidateIds: [itemId] }]);
const compare = (more: Fields = {}, who = a) => sendForm("outfit-scan/compare/route.ts", "outfit-scan/compare", { photo: picture, questions: asked(itemA), ...more }, who);
const search = (body: object | string, who = a) => sendJson("products/search/route.ts", "products/search", body, who);
const judge = (fields: Fields, who = a) => sendForm("products/compare/route.ts", "products/compare", fields, who);
const shop = (body: object | string) => sendJson("shop/route.ts", "shop", body, a);
const cut = (itemId: string, ai = false, who = a) => sendJson("items/[id]/cutout/route.ts", `items/${itemId}/cutout${ai ? "?ki=1" : ""}`, "{}", who);
const keepCut = (itemId: string, fields: Fields, who = a) => sendForm("items/[id]/cutout/route.ts", `items/${itemId}/cutout`, fields, who, "PUT");
const connect = (itemId: string, fields: Fields, who = a) => sendForm("items/[id]/product/route.ts", `items/${itemId}/product`, fields, who);
const facts = (more: object = {}) => JSON.stringify({ name: "Wollpullover", brand: "Laufgut", material: "Wolle", shopUrl: "https://shop.example/p/1", product: null, ...more });
const rowOf = (id: string) => asAdmin(async (c) => (await c.query("SELECT * FROM app.items WHERE id = $1", [id])).rows[0]);
const usePictureLimit = () => asAdmin((c) => c.query(
  "INSERT INTO app.ai_usage (user_id, bucket, window_start, count) VALUES ($1, 'pictures:hour', date_trunc('hour', now()), $2) ON CONFLICT (user_id, bucket, window_start) DO UPDATE SET count = excluded.count",
  [a.id, AI_LIMITS.pictures.hour],
));

beforeAll(async () => {
  mock = await startMockProvider();
  [a, b, stranger] = [await member("a"), await member("b"), await member("stranger")];
  for (const who of [a, b]) {
    await runAsUser(who.id, async (tx) => {
      await getProfile(tx, who.id, "de");
      await saveAiSettings(tx, who.id, { baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "mock-image", rerankEnabled: true, looksPhotos: false, apiKey: KEY, productSearch: true, searchUsed: false, searchCountry: "DE" });
    });
  }
  // A garment on plain white, so that it can be cut out without an AI.
  picture = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#ffffff" } })
    .composite([{ input: Buffer.from('<svg width="600" height="800"><rect x="200" y="200" width="200" height="400" fill="#204060"/></svg>') }]).jpeg({ quality: 95 }).toBuffer();
  itemA = (await (await upload(a.cookie, picture)).json()).itemId;
  itemB = (await (await upload(b.cookie, await photo(1))).json()).itemId;
});
beforeEach(async () => {
  mock.setMode("ok");
  await asAdmin((c) => c.query("DELETE FROM app.ai_usage"));
});
afterAll(() => mock.close());

/** Every route that always asks the provider, with a valid request. */
const asking: [string, (who?: Person) => Promise<Response>][] = [
  ["chat", (who) => chat(question(), who)], ["ratings", (who) => rate({}, who)], ["outfit-scan", (who) => scan({}, who)], ["inspiration", (who) => inspire({}, who)],
  ["recreate", (who) => rebuild({}, who)],
];

describe("AI routes", () => {
  it("answer with a result, and send the key to the provider only", async () => {
    for (const [name, ask] of asking) {
      mock.setMode("ok");
      const response = await ask();
      const text = await response.text();
      expect(response.status, `${name}: ${text}`).toBe(200);
      expect(response.headers.get("cache-control"), name).toMatch(/^no-store/);
      expect(text, name).not.toContain(KEY);
      expect(mock.requests[0].headers.authorization, name).toBe(`Bearer ${KEY}`);
      expect(JSON.stringify(mock.requests.map((r) => r.body)), name).not.toContain(a.email);
    }
  });

  it("explain a provider failure without its answer or the key", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const [name, ask] of asking) for (const mode of ["401", "404", "invalid_json"] as const) {
      mock.setMode(mode);
      const { status, body } = await answer(await ask());
      expect(status, `${name} ${mode}`).toBe(502);
      expect(Object.keys(body), name).toEqual(["error", "code"]);
      expect(body.code, name).toMatch(/^[a-z_]+$/);
      expect(body.error, name).not.toMatch(/Bearer|Incorrect|kaputt|words-/);
    }
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);
    log.mockRestore();
  });

  it("ask nobody while no provider is set up", async () => {
    for (const [name, ask] of asking) expect((await answer(await ask(stranger))).body.error, name).toContain("kein KI-Anbieter");
    expect(mock.requests).toEqual([]);
  });

  it("refuse incomplete requests before they ask the provider", async () => {
    const refused: [string, Response, number][] = [
      ["chat without text", await chat(question({ text: " " })), 400],
      ["chat without JSON", await chat("{"), 400],
      ["chat too long", await chat(question({ text: "x".repeat(11_000) })), 413],
      ["rating for an unknown occasion", await rate({ occasion: "party" }), 400],
      ["rating for a name every object has", await rate({ occasion: "constructor" }), 400],
      ["rating of no picture", await rate({ photo: Buffer.from("no picture") }), 422],
      ["rating without a photo", await rate({ photo: "text" }), 400],
      ["scan of no picture", await scan({ photo: Buffer.from("no picture") }), 422],
      ["scan without a form", await sendJson("outfit-scan/route.ts", "outfit-scan", "{}", a), 400],
      ["inspiration of an unknown kind", await inspire({ kind: "other" }), 400],
      ["inspiration with too many pictures", await inspire({ count: "99" }), 400],
      ["inspiration without a photo", await inspire({ photo: "text" }), 400],
      ["recreation of no picture", await rebuild({ photo: Buffer.from("no picture") }), 422],
      ["recreation without a photo", await rebuild({ photo: "text" }), 400],
      ["comparison without questions", await compare({ questions: "[]" }), 400],
      ["comparison with broken JSON", await compare({ questions: "[" }), 400],
      ["comparison of no picture", await compare({ photo: Buffer.from("no picture") }), 422],
    ];
    for (const [name, response, status] of refused) expect(response.status, name).toBe(status);
    expect(mock.requests).toEqual([]);
  });

  it("count per person, so that one person cannot use up the limit of another", async () => {
    for (let i = 0; i < AI_LIMITS.inspiration.hour; i++) expect((await inspire()).status).toBe(200);
    expect(await answer(await inspire())).toMatchObject({ status: 502, body: { error: expect.stringContaining("Limit") } });
    expect((await inspire({}, b)).status).toBe(200);
  });

  it("say nothing about an unexpected error in the answer or the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const failure = new Error("relation app.hidden_table is broken");
    vi.mocked(converse).mockRejectedValueOnce(failure);
    vi.mocked(searchProducts).mockRejectedValueOnce(failure);
    vi.mocked(lookUpShop).mockRejectedValueOnce(failure);
    vi.mocked(previewCutout).mockRejectedValueOnce(failure);
    for (const response of [await chat(question()), await search({ query: "Hoodie" }), await shop({ url: "https://shop.example/p" }), await cut(itemA)]) {
      const { status, body } = await answer(response);
      expect(status).toBe(500);
      expect(body.error).not.toContain("hidden");
    }
    expect(log).toHaveBeenCalledTimes(4);
    expect(JSON.stringify(log.mock.calls)).not.toContain("hidden");
    log.mockRestore();
  });

  it("tell the person when a chat answer is still on its way", async () => {
    vi.mocked(converse).mockRejectedValueOnce(new ChatProblem("still_answering", "Noise AI antwortet noch."));
    expect(await answer(await chat(question()))).toEqual({ status: 409, body: { error: "Noise AI antwortet noch.", code: "still_answering" } });
  });
});

describe("looks of the day by the AI", () => {
  type Shown = { key: string; pieces: { id: string }[] };
  /** Reads to the last line. `told`: the looks that came one by one before it. */
  const looks = async (more: object = {}, who = c) => {
    const response = await sendJson("looks/route.ts", "looks", { day: "today", ...more }, who);
    if (response.status !== 200) return { ...(await answer(response)), told: [] };
    const lines = (await response.text()).trimEnd().split("\n").map((line) => JSON.parse(line) as { look: Shown; done: { looks: Shown[] } });
    return { status: 200, body: lines.at(-1)!.done, told: lines.slice(0, -1).map(({ look }) => look.key) };
  };
  const ids = (body: { looks: { pieces: { id: string }[] }[] }) => body.looks.map((l) => l.pieces.map((p) => p.id).sort().join("+"));
  const view = (day: "today" | "tomorrow" = "today") => loadDayPage(c.id, day);
  const settings = (rerankEnabled: boolean, looksPhotos = false) => runAsUser(c.id, (tx) => saveAiSettings(tx, c.id, { baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", rerankEnabled, looksPhotos, apiKey: KEY, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  let c: Person;
  const own: string[] = [];
  let photographed: Promise<{ itemId: string }>;
  beforeAll(async () => {
    c = await member("c");
    await runAsUser(c.id, (tx) => getProfile(tx, c.id, "de"));
    for (let i = 0; i < 4; i++) for (const category of ["top", "pants", "shoes"] as const) own.push(await createTestItem(c.id, { category, layer: category === "top" ? "base" : null, name: `${category} ${i}` }));
    await settings(true);
    photographed = upload(c.cookie, picture).then((r) => r.json());
    await photographed;
  });
  const asks = () => mock.requests.filter((r) => /task\W+looks/.test(JSON.stringify(r.body)));

  it("ask once for the day, also from two tabs, and send only own pieces", async () => {
    expect(await view()).toMatchObject({ byAi: true, ask: true, looks: [] });
    const [first, second] = await Promise.all([looks(), looks()]);
    expect(first.status).toBe(200);
    // Whoever comes after the answer is stored gets its looks together, so only the one that asked surely sees them one by one.
    const told = [first.told, second.told].filter((keys) => keys.length > 0);
    expect(told.length).toBeGreaterThan(0);
    for (const keys of told) expect(keys).toEqual(ids(first.body));
    expect(ids(first.body)).toHaveLength(3);
    expect(ids(second.body)).toEqual(ids(first.body));
    expect(asks()).toHaveLength(1);
    const sent = JSON.stringify(asks()[0].body);
    for (const id of own) expect(sent).toContain(id);
    expect(sent).not.toContain(itemA);
    const later = await view();
    expect(later.ask).toBe(false);
    expect(ids(later)).toEqual(ids(first.body));
    expect(later.looks[0]).toMatchObject({ role: "idea", title: "Ruhig und klar" });
    expect(asks()).toHaveLength(1);
  });
  it("get the name and the note of an event, but not when it is", async () => {
    const day = addDays(localDay("Europe/Berlin"), 45) as IsoDay;
    expect(await saveEvent(c.id, { event: "Hochzeit", day, occasion: "celebration", eveningOccasion: null, note: "im Garten" })).toMatchObject({ ok: true });
    expect(await loadDayPage(c.id, day)).toMatchObject({ event: "Hochzeit", ask: true, looks: [] });
    const { status, body } = await looks({ day });
    expect([status, ids(body).length]).toEqual([200, 3]);
    expect(asks()).toHaveLength(1);
    const sent = JSON.stringify(asks()[0].body);
    expect(sent).toContain("Hochzeit, Celebration, im Garten");
    expect(sent).not.toContain(day);
    // The look the person chooses stays, also when other ones are asked for.
    const chosen = body.looks[1].pieces.map((p: { id: string }) => p.id);
    expect(await reserveLook(c.id, day, chosen)).toMatchObject({ ok: true });
    await looks({ day, again: true });
    expect((await loadDayPage(c.id, day)).looks[0]).toMatchObject({ role: "current" });
    expect(ids(await loadDayPage(c.id, day))[0]).toBe([...chosen].sort().join("+"));
    await runAsUser(c.id, (tx) => deleteEvent(tx, c.id, day));
  });
  it("give other ones on request and keep the old ones when that fails", async () => {
    const before = ids(await view());
    mock.setMode("500");
    expect((await looks({ again: true })).status).toBe(502);
    expect(ids(await view())).toEqual(before);
    mock.setMode("ok");
    const { body } = await looks({ again: true });
    expect(ids(body)).not.toEqual(before);
    expect(ids(await view())).toEqual(ids(body));
  });
  it("drop a look whose piece is in the laundry, and are asked again for another occasion", async () => {
    const [look] = (await view()).looks;
    await runAsUser(c.id, (tx) => setAvailability(tx, look.pieces[0].id, "laundry"));
    expect(ids(await view())).not.toContain(look.key);
    await runAsUser(c.id, (tx) => changePlan(tx, c.id, "today", { occasion: "client" }));
    expect((await view()).ask).toBe(true);
  });
  it("say so when the provider invents pieces, after one more try, and store nothing", async () => {
    mock.setMode("invented_ids");
    const before = asks().length;
    expect(await looks()).toMatchObject({ status: 502, body: { code: "invalid_output" } });
    expect(asks().length - before).toBe(2);
    expect((await view()).ask).toBe(true);
    // The way out: the looks of the app, only because the person asks for them.
    expect((await runAsUser(c.id, (tx) => dayView(tx, c.id, "today", { withoutAi: true }))).looks.length).toBeGreaterThan(0);
  });
  it("show pictures of the own pieces only after the person allowed it", async () => {
    const image = (r: { body: { messages: { content: unknown }[] } }) => JSON.stringify(r.body.messages).includes("image_url");
    await runAsUser(c.id, async (tx) => setAvailability(tx, (await photographed).itemId, "available"));
    await looks({ again: true });
    expect(image(asks().at(-1)!)).toBe(false);
    await settings(true, true);
    expect((await looks({ again: true })).status).toBe(200);
    const last = asks().at(-1)!;
    expect(image(last)).toBe(true);
    expect(last.body.model).toBe("mock-vision");
    const numbered = JSON.stringify(last.body).match(/picture\\+":\d+/g);
    expect(numbered).toHaveLength(1);
  });
  it("send nothing while the person has not switched them on, and need a sign-in and a valid question", async () => {
    await settings(false);
    const before = asks().length;
    expect(await looks()).toMatchObject({ status: 502, body: { code: "not_configured" } });
    expect(await view()).toMatchObject({ byAi: false, ask: false });
    expect(asks()).toHaveLength(before);
    expect((await looks({ day: "yesterday" })).status).toBe(400);
    expect((await looks({}, { ...c, cookie: "" })).status).toBe(401);
  });
});

describe("a look rebuilt from a picture", () => {
  type Shown = { title: string; closeness: string; whole: boolean; lines: { name: string | null; verdict: string; piece: { id: string } | null; away: string | null }[] };
  const recreate = async (who = r, fields: Fields = {}) => {
    const response = await rebuild(fields, who);
    if (response.status !== 200) return { ...(await answer(response)), told: [] as Shown[] };
    const lines = (await response.text()).trimEnd().split("\n").map((line) => JSON.parse(line) as { look: Shown; done: { seen: number; looks: Shown[] } });
    return { status: 200, body: lines.at(-1)!.done, told: lines.slice(0, -1).map(({ look }) => look) };
  };
  const settings = (rerankEnabled: boolean, looksPhotos: boolean) => runAsUser(r.id, (tx) => saveAiSettings(tx, r.id, { baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", rerankEnabled, looksPhotos, apiKey: KEY, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  const images = (request: { body: { messages: { content: unknown }[] } }) => JSON.stringify(request.body.messages).split('"image_url":').length - 1;
  const used = (look: Shown) => look.lines.flatMap(({ piece }) => piece?.id ?? []);
  let r: Person;
  const own: Record<"top" | "pants" | "shoes", string[]> = { top: [], pants: [], shoes: [] };
  beforeAll(async () => {
    r = await member("r");
    await runAsUser(r.id, (tx) => getProfile(tx, r.id, "de"));
    for (let i = 0; i < 2; i++) for (const category of ["top", "pants", "shoes"] as const) own[category].push(await createTestItem(r.id, { category, layer: category === "top" ? "base" : null, name: `${category} ${i}` }));
    await settings(true, true);
    await upload(r.cookie, picture);
  });

  it("tells each look on its own line, names what is missing and sends only own pieces", async () => {
    const { status, body, told } = await recreate();
    expect(status).toBe(200);
    expect(told).toEqual(body.looks);
    expect(body.seen).toBe(4);
    expect(body.looks.map((l: Shown) => [l.title, l.closeness, l.whole])).toEqual([["Nah am Bild", "direction", true], ["Etwas freier", "direction", true]]);
    expect(body.looks[0].lines.map((l: Shown["lines"][number]) => [l.name, l.verdict])).toEqual([["Heller Strickpullover", "similar"], ["Dunkelblaue Hose", "similar"], ["Rote Sneaker", "similar"], ["Silberne Kette", "missing"]]);
    expect(mock.requests).toHaveLength(1);
    const sent = JSON.stringify(mock.requests[0].body);
    for (const id of Object.values(own).flat()) expect(sent).toContain(id);
    for (const id of [itemA, itemB]) expect(sent).not.toContain(id);
  });
  it("asks for the picture and the sheets of the own pieces only with permission, and otherwise for the picture alone", async () => {
    await recreate();
    expect(images(mock.requests[0])).toBe(2);
    for (const [byAi, photos] of [[true, false], [false, true]] as const) {
      mock.setMode("ok"); // forgets the requests
      await settings(byAi, photos);
      expect((await recreate()).status).toBe(200);
      expect(images(mock.requests[0]), `${byAi} ${photos}`).toBe(1);
    }
    await settings(true, true);
  });
  it("uses a piece from the laundry, but says that it cannot be worn today", async () => {
    await runAsUser(r.id, async (tx) => { for (const id of own.pants) await setAvailability(tx, id, "laundry"); });
    const { body } = await recreate();
    const [, pants] = body.looks[0].lines;
    expect(pants).toMatchObject({ piece: { id: expect.any(String) }, away: expect.stringContaining("Wäsche") });
    expect(body.looks[0].lines[0].away).toBeNull();
    await runAsUser(r.id, async (tx) => { for (const id of own.pants) await setAvailability(tx, id, "available"); });
  });
  it("shows what is there when a main part is missing in the closet", async () => {
    const ask = async () => (await recreate()).body.looks[0] as Shown;
    await asAdmin((c) => c.query("UPDATE app.items SET category = 'accessory' WHERE id = ANY($1)", [own.shoes]));
    const look = await ask();
    expect(look).toMatchObject({ whole: false });
    expect(look.lines[2]).toMatchObject({ name: "Rote Sneaker", verdict: "missing", piece: null });
    await asAdmin((c) => c.query("UPDATE app.items SET category = 'shoes' WHERE id = ANY($1)", [own.shoes]));
    expect(await ask()).toMatchObject({ whole: true });
  });
  it("never shows a piece of somebody else, also when the provider names one", async () => {
    mock.setAnswer((data) => {
      if (data.task !== "recreate") return null;
      const part = (garment: number, itemId: string) => ({ garment, itemId, match: "close", note: "" });
      const garments = ["top", "pants", "shoes"].map((category) => ({ name: category, category, layer: null, subcategory: null, color: null, pattern: null }));
      return { garments, looks: [{ idea: "", parts: [part(1, itemA), part(2, own.pants[0]), part(3, own.shoes[0])], weakness: "", title: "Fremd", reason: "x" }] };
    });
    const { body } = await recreate();
    expect(mock.requests).toHaveLength(2);
    expect(body.looks.flatMap(used)).not.toContain(itemA);
    mock.setAnswer(null);
  });
  it("stores nothing of the picture or the answer", async () => {
    const tables = ["media", "media_variants", "outfits", "outfit_items", "outfit_ratings", "product_searches", "chat_messages", "day_plans", "analysis_jobs"];
    const count = () => asAdmin(async (c) => (await c.query(`SELECT ${tables.map((t) => `(SELECT count(*) FROM app.${t}) AS ${t}`).join(", ")}`)).rows[0]);
    const before = await count();
    expect((await recreate()).status).toBe(200);
    expect(await count()).toEqual(before);
  });
  it("counts to the limit for looks and says so", async () => {
    await asAdmin((c) => c.query("INSERT INTO app.ai_usage (user_id, bucket, window_start, count) VALUES ($1, 'looks:hour', date_trunc('hour', now()), $2)", [r.id, AI_LIMITS.looks.hour]));
    expect(await recreate()).toMatchObject({ status: 429, body: { code: "limit_reached", error: expect.stringContaining("Limit") } });
    expect(mock.requests).toEqual([]);
  });
  it("keeps the answer and the picture out of the log when something breaks", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    await recreate();
    expect(log.mock.calls.length).toBeGreaterThan(0);
    for (const word of ["Strickpullover", "Nah am Bild", own.top[0], r.id]) expect(JSON.stringify(log.mock.calls)).not.toContain(word);
    log.mockRestore();
  });
  it("needs a sign-in and a question from the app itself", async () => {
    expect((await recreate({ ...r, cookie: "" })).status).toBe(401);
    const foreign = await call(route("recreate/route.ts", "POST"), `${BASE}/api/recreate`, { method: "POST", cookie: r.cookie, body: form({ photo: picture }), origin: "https://evil.example" });
    expect(foreign.status).toBe(403);
    expect(mock.requests).toEqual([]);
  });
});

describe("a week by the AI", () => {
  let d: Person;
  const own: string[] = [];
  const settings = (rerankEnabled: boolean) => runAsUser(d.id, (tx) => saveAiSettings(tx, d.id, { baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", rerankEnabled, looksPhotos: false, apiKey: KEY, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  beforeAll(async () => {
    d = await member("d");
    await runAsUser(d.id, (tx) => getProfile(tx, d.id, "de"));
    for (let i = 0; i < 9; i++) own.push(await createTestItem(d.id, { category: "top", layer: "base", name: `Hemd ${i}` }));
    for (const category of ["pants", "shoes"] as const) for (let i = 0; i < 3; i++) own.push(await createTestItem(d.id, { category, layer: null, name: `${category} ${i}` }));
    await settings(true);
  });
  const asks = () => mock.requests.filter((r) => /task\W+week/.test(JSON.stringify(r.body)));
  const plan = async (who = d, body: object = { week: true }): Promise<{ status: number; body: WeekAnswer; told: string[] }> => {
    const response = await sendJson("looks/route.ts", "looks", body, who);
    if (response.status !== 200) return { ...(await answer(response)), told: [] };
    const lines = (await response.text()).trimEnd().split("\n").map((line) => JSON.parse(line) as { look: WeekPart; done: WeekAnswer });
    return { status: 200, body: lines.at(-1)!.done, told: lines.slice(0, -1).map(({ look }) => look.day) };
  };
  const ids = (view: WeekView) => view.days.map((day) => day.pieces.map((p) => p.id).sort().join("+"));
  const page = () => loadWeekPage(d.id);

  it("is planned with one question, also from two tabs, and tells the provider no date", async () => {
    expect((await page()).days.map((day) => day.state)).toEqual(Array(7).fill("open"));
    expect(asks()).toHaveLength(0);
    const [first, second] = await Promise.all([plan(), plan()]);
    expect(first).toMatchObject({ status: 200, body: { ok: true, text: "Die KI hat 7 Tage geplant." } });
    expect(ids(second.body.view)).toEqual(ids(first.body.view));
    expect(asks()).toHaveLength(1);
    const { days } = first.body.view;
    expect(first.told).toEqual(days.map((day) => day.day));
    expect(days.every((day, i) => day.state === "planned" && day.title === `Tag ${i + 1}`)).toBe(true);
    expect(new Set(ids(first.body.view)).size).toBe(7);
    const sent = JSON.stringify(asks()[0].body);
    for (const id of own) expect(sent).toContain(id);
    expect(sent).not.toContain(itemA);
    for (const day of days) expect(sent).not.toContain(day.day);
    // The page of a planned day shows this look and has nothing left to ask.
    expect(await loadDayPage(d.id, days[3].day as IsoDay)).toMatchObject({ ask: false, looks: [{ role: "planned", title: "Tag 4" }] });
    expect(asks()).toHaveLength(1);
  });
  it("gives other looks the next time, and leaves alone what the person decided", async () => {
    const before = await page();
    const kept = before.days[2].pieces.map((p) => p.id);
    await runAsUser(d.id, (tx) => swapPiece(tx, d.id, { choice: before.days[2].day as IsoDay, itemIds: kept, outId: kept.find((id) => own.indexOf(id) >= 12)!, notToday: false, acceptMore: false }));
    const decided = await page();
    const { body } = await plan();
    expect(asks()).toHaveLength(1);
    const data = JSON.parse(asks()[0].body.messages[1].content);
    expect(data.days.map((day: { day: number }) => day.day)).toEqual([1, 2, 4, 5, 6, 7]);
    expect(data.fixed).toEqual([{ day: 3, itemIds: expect.arrayContaining(decided.days[2].pieces.map((p) => p.id)) }]);
    expect(ids(body.view)[2]).toBe(ids(decided)[2]);
    for (const i of [0, 1, 3, 4, 5, 6]) expect(ids(body.view)[i], String(i)).not.toBe(ids(decided)[i]);
  });
  it("is completed by the app where the AI finds nothing that may stay", async () => {
    // The same look for every day: only one of them can stay, also after the second question.
    mock.setAnswer((data) => ({ looks: data.days.map((day: { day: number }) => ({ day: day.day, idea: "", weakness: "", itemIds: [own[0], own[9], own[12]], title: "Immer gleich", reason: "Darum." })) }));
    const { body } = await plan();
    mock.setAnswer(null);
    expect(asks()).toHaveLength(2);
    expect(body.text).toBe("Die KI hat einen Tag geplant. 5 weitere hat die App ausgesucht.");
    expect(new Set(ids(body.view)).size).toBe(7);
    expect(body.view.days.filter((day) => day.title === "Immer gleich")).toHaveLength(1);
  });
  it("does not overwrite a day that changed while the AI was thinking", async () => {
    const { days } = await page();
    const gate = Promise.withResolvers<void>();
    mock.setAnswer(async () => { await gate.promise; return null; });
    const planning = plan();
    await vi.waitFor(() => expect(asks()).toHaveLength(1));
    await runAsUser(d.id, (tx) => changePlan(tx, d.id, days[5].day as IsoDay, { occasion: "celebration" }));
    gate.resolve();
    const { body } = await planning;
    mock.setAnswer(null);
    expect(body.text).toMatch(/^Die KI hat 5 Tage geplant\./);
    expect(body.view.days[5]).toMatchObject({ state: "open", occasion: "celebration" });
  });
  it("changes nothing when the provider fails, and asks nobody without permission, look or sign-in", async () => {
    const before = ids(await page());
    mock.setMode("500");
    expect((await plan()).status).toBe(502);
    mock.setMode("invented_ids");
    expect(await plan()).toMatchObject({ status: 502, body: { code: "invalid_output" } });
    mock.setMode("ok");
    expect(ids(await page())).toEqual(before);
    expect((await plan({ ...d, cookie: "" })).status).toBe(401);
    expect((await plan(d, { week: "yes" })).status).toBe(400);
    expect((await plan(d, { day: "2020-01-01" })).status).toBe(400);
    for (const id of own.slice(12)) await runAsUser(d.id, (tx) => setAvailability(tx, id, "lent"));
    expect(await plan()).toMatchObject({ status: 200, body: { ok: false, text: expect.stringContaining("kein vollständiger Look möglich") } });
    await settings(false);
    expect(await plan()).toMatchObject({ status: 502, body: { code: "not_configured" } });
    expect(asks()).toHaveLength(0);
  });
});

describe("a journey packed by the AI", () => {
  let e: Person;
  const own: string[] = [];
  const day = (ahead: number) => addDays(localDay("Europe/Berlin"), ahead) as IsoDay;
  const values = (first: number, last: number, bag: BagId) => ({ place: { name: "Lissabon, Portugal", latitude: 38.72, longitude: -9.13 }, firstDay: day(first), lastDay: day(last), bag, washes: false, occasion: "culture" as const });
  const start = async (first: number, last: number, bag: BagId) => { const saved = await createTrip(e.id, values(first, last, bag)); if (!saved.ok) throw new Error(saved.text); return saved.id; };
  const remove = (id: string) => runAsUser(e.id, (tx) => deleteTrip(tx, e.id, id));
  const page = async (id: string) => (await loadTripPage(e.id, id))!;
  const asks = () => mock.requests.filter((r) => /task\W+week/.test(JSON.stringify(r.body)));
  const sent = (at = 0) => JSON.parse(asks()[at].body.messages[1].content);
  const plan = async (trip: string, who = e): Promise<{ status: number; body: WeekAnswer }> => {
    const response = await sendJson("looks/route.ts", "looks", { week: true, trip }, who);
    if (response.status !== 200) return answer(response);
    return { status: 200, body: JSON.parse((await response.text()).trimEnd().split("\n").at(-1)!).done };
  };
  const listed = (view: WeekView) => view.trip!.entries.flatMap((entry) => (entry.piece ? [entry.piece.id] : [])).sort();
  const worn = (view: WeekView) => [...new Set(view.days.flatMap((d) => d.pieces.map((p) => p.id)))].sort();
  beforeAll(async () => {
    env().weatherUrl = env().weatherArchiveUrl = "http://127.0.0.1:1";
    e = await member("e");
    await runAsUser(e.id, (tx) => getProfile(tx, e.id, "de"));
    for (let i = 0; i < 9; i++) own.push(await createTestItem(e.id, { category: "top", layer: "base", name: `Hemd ${i}` }));
    for (const category of ["pants", "shoes"] as const) for (let i = 0; i < 3; i++) own.push(await createTestItem(e.id, { category, layer: null, name: `${category} ${i}` }));
    await runAsUser(e.id, (tx) => saveAiSettings(tx, e.id, { baseUrl: mock.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", rerankEnabled: true, looksPhotos: false, apiKey: KEY, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  });

  it("asks once for all days, tells the size of the bag but neither destination nor date, and writes the list for these looks", async () => {
    const id = await start(3, 6, "suitcase");
    const { status, body } = await plan(id);
    expect([status, body.text]).toEqual([200, "Die KI hat 4 Tage geplant."]);
    expect(asks()).toHaveLength(1);
    expect(sent()).toMatchObject({ bag: { litres: 40, packed: [] }, days: [1, 2, 3, 4].map((n) => ({ day: n, occasion: expect.any(String) })) });
    expect(sent().pieces.every((piece: { litres: number }) => piece.litres > 0)).toBe(true);
    const all = JSON.stringify(asks()[0].body);
    for (const secret of ["Lissabon", "38.7", "-9.1", ...body.view.days.map((d) => d.day)]) expect(all).not.toContain(secret);
    expect(body.view.days.map((d) => d.title)).toEqual(["Tag 1", "Tag 2", "Tag 3", "Tag 4"]);
    expect(listed(body.view)).toEqual(worn(body.view));
    expect(body.view.trip!.litres).toBeLessThanOrEqual(40);
    // Open "Today" of such a day: the look is there, and nothing is asked again.
    expect(await loadDayPage(e.id, day(4))).toMatchObject({ ask: false, looks: [{ role: "planned", title: "Tag 2" }] });
    expect(asks()).toHaveLength(1);
    await remove(id);
  });

  it("does not let the bag overflow: what does not fit is asked for once more and then chosen by the app", async () => {
    const id = await start(3, 9, "backpack");
    // Every day wants other shoes and other trousers.
    mock.setAnswer((data) => ({ looks: data.days.map((d: { day: number }) => ({ day: d.day, idea: "", weakness: "", itemIds: [own[d.day], own[9 + (d.day % 3)], own[12 + (d.day % 3)]], title: `Voll ${d.day}`, reason: "Darum." })) }));
    const { body } = await plan(id);
    mock.setAnswer(null);
    expect(asks()).toHaveLength(2);
    expect(sent(1).rejected.flatMap((r: { problems: string[] }) => r.problems)).toContain("bag_too_full");
    expect(body.view.days.every((d) => d.state === "planned" && d.pieces.length > 0)).toBe(true);
    expect(body.view.days.filter((d) => d.title?.startsWith("Voll")).length).toBeGreaterThan(0);
    expect(body.view.trip!.litres).toBeLessThanOrEqual(10);
    expect(listed(body.view)).toEqual(worn(body.view));
    await remove(id);
  });

  it("only gets what is in the bag once the journey has begun", async () => {
    const id = await start(0, 3, "cabin");
    const bag = listed(await page(id));
    const { body } = await plan(id);
    expect(sent()).not.toHaveProperty("bag");
    expect(sent().pieces.map((piece: { id: string }) => piece.id).sort()).toEqual(bag);
    for (const piece of worn(body.view)) expect(bag).toContain(piece);
    expect(listed(body.view)).toEqual(bag);
    await remove(id);
  });

  it("does not bring back a journey that is deleted, or a larger bag, while the AI is thinking", async () => {
    const thinking = async (id: string, meanwhile: () => Promise<unknown>) => {
      const gate = Promise.withResolvers<void>();
      mock.setAnswer(async () => { await gate.promise; return null; });
      const planning = plan(id);
      await vi.waitFor(() => expect(asks()).toHaveLength(1));
      await meanwhile();
      gate.resolve();
      const { body } = await planning;
      mock.setAnswer(null);
      return body;
    };
    const id = await start(3, 8, "suitcase");
    const smaller = await thinking(id, () => updateTrip(e.id, id, values(3, 8, "backpack")));
    expect(smaller.view.trip!.litres).toBeLessThanOrEqual(10);
    expect(smaller.view.days.every((d) => d.pieces.length > 0)).toBe(true);
    mock.setMode("ok");
    expect(await thinking(id, () => remove(id))).toMatchObject({ ok: false, text: expect.stringContaining("gibt es nicht mehr") });
    expect(await loadTripPage(e.id, id)).toBeNull();
    expect((await loadWeekPage(e.id)).days.every((d) => d.trip === null)).toBe(true);
  });

  it("is not planned for somebody else, or without an id", async () => {
    const id = await start(3, 4, "cabin");
    expect((await plan(id, b)).status).toBe(400);
    expect((await plan("x")).status).toBe(400);
    expect(asks()).toHaveLength(0);
  });
});

describe("garments of another person", () => {
  it("never reach the provider in a comparison", async () => {
    expect(await answer(await compare())).toEqual({ status: 200, body: { answers: [{ index: 0, itemId: itemA }] } });
    expect(mock.requests).toHaveLength(1);
    mock.setMode("ok"); // forgets the request
    expect(await answer(await compare({}, b))).toEqual({ status: 200, body: { answers: [] } });
    expect(mock.requests).toEqual([]);
  });

  it("are not part of the wardrobe that a chat or a rating sends", async () => {
    await chat(question(), b);
    await rate({}, b);
    const sent = JSON.stringify(mock.requests.map((r) => r.body));
    expect(sent).toContain(itemB);
    expect(sent).not.toContain(itemA);
  });

  it("can be rated for an occasion in the person's own words, with what else matters", async () => {
    const { id } = await (await rate({ occasion: "", ownOccasion: "x" })).json().catch(() => ({ id: undefined }));
    expect(id).toBeUndefined();
    const own = form({ requestKey: randomUUID(), ownOccasion: "  Metalcore-\nKonzert ", note: "mit Freunden, danach Bar", keepPhoto: "false", photo: picture });
    const response = await call(route("ratings/route.ts", "POST"), `${BASE}/api/ratings`, { method: "POST", cookie: a.cookie, body: own });
    expect(response.status).toBe(200);
    const row = await asAdmin(async (c) => (await c.query("SELECT occasion, note FROM app.outfit_ratings WHERE id = $1", [""+(await response.json()).id])).rows[0]);
    expect(row).toEqual({ occasion: "Metalcore- Konzert", note: "mit Freunden, danach Bar" });
    const sent = JSON.stringify(mock.requests.map((r) => r.body));
    expect(sent).toContain("Metalcore- Konzert");
    expect(sent).toContain("danach Bar");
    expect((await rate({ occasion: "casual", note: "x".repeat(301) })).status).toBe(400);
  });

  it("keep their rating to themselves", async () => {
    const { id } = await (await rate()).json();
    const state = () => asAdmin(async (c) => (await c.query("SELECT result FROM app.outfit_ratings WHERE id = $1", [id])).rows[0].result);
    const before = await state();
    expect(await answer(await rateAgain(id, b))).toEqual({ status: 200, body: { compared: false } });
    expect(await state()).toEqual(before);
    expect((await rateAgain("not-a-uuid")).status).toBe(404);
    expect((await rateAgain(id, a, Buffer.from("no picture"))).status).toBe(422);
    expect((await rateAgain(id)).status).toBe(200);
  });

  it("cannot be cut out, connected with a shop or searched for", async () => {
    const before = await rowOf(itemA);
    const mediaId = await mediaOf(itemA);
    expect((await cut(itemA, false, b)).status).toBe(404);
    expect((await keepCut(itemA, { mediaId, photo: picture }, b)).status).toBe(409);
    expect((await connect(itemA, { facts: facts() }, b)).status).toBe(404);
    expect((await connect(itemA, { facts: facts(), photo: picture }, b)).status).toBe(404);
    expect((await search({ query: "Hoodie", itemId: itemA }, b)).status).toBe(404);
    expect(await rowOf(itemA)).toEqual(before);
    expect(await mediaOf(itemA)).toBe(mediaId);
  });
});

describe("cutouts", () => {
  it("are previewed, kept and shown to their owner", async () => {
    const preview = await answer(await cut(itemA));
    expect(preview).toMatchObject({ status: 200, body: { picture: expect.any(String) } });
    const { mediaId } = preview.body;
    const kept = Buffer.from(preview.body.picture, "base64");
    expect(await answer(await keepCut(itemA, { mediaId, photo: kept }))).toEqual({ status: 200, body: { ok: true } });
    const shown = (who: Person) => call(route("media/[id]/route.ts"), `${BASE}/api/media/${mediaId}?variant=cutout`, { cookie: who.cookie });
    expect((await shown(a)).status).toBe(200);
    expect((await shown(b)).status).toBe(404);
    expect((await keepCut(itemA, { mediaId: "x", photo: kept })).status).toBe(400);
    expect((await keepCut(itemA, { mediaId })).status).toBe(400);
    expect((await keepCut(itemA, { mediaId, photo: picture })).status).toBe(422); // nothing see-through in it
    expect((await keepCut(itemA, { mediaId: randomUUID(), photo: kept })).status).toBe(409);
    expect((await cut("not-a-uuid")).status).toBe(404);
  });

  it("use the AI only when the person asks for it, and never send a photo to a provider that cannot do it", async () => {
    await cut(itemA);
    expect(mock.requests).toEqual([]);
    expect(await answer(await cut(itemA, true))).toMatchObject({ status: 502, body: { error: expect.stringContaining("stellt keine Bilder frei") } });
    expect(mock.requests).toEqual([]); // the mock is no provider whose picture tools the app speaks
  });

  it("have a limit", async () => {
    await usePictureLimit();
    expect((await cut(itemA)).status).toBe(429);
    expect((await keepCut(itemA, { mediaId: await mediaOf(itemA), photo: picture })).status).toBe(429);
  });
});

describe("shops", () => {
  it("connect an own garment and refuse other links", async () => {
    expect(await answer(await connect(itemA, { facts: facts() }))).toEqual({ status: 200, body: { ok: true } });
    expect(await rowOf(itemA)).toMatchObject({ user_id: a.id, name: "Wollpullover", brand: "Laufgut" });
    for (const bad of ["{", facts({ shopUrl: "javascript:alert(1)" }), facts({ name: "x".repeat(81) })]) expect((await connect(itemA, { facts: bad })).status, bad.slice(0, 60)).toBe(400);
    expect((await connect(itemA, { facts: facts(), photo: Buffer.from("no picture") })).status).toBe(422);
    expect((await connect("not-a-uuid", { facts: facts() })).status).toBe(404);
    expect((await connect(randomUUID(), { facts: facts() })).status).toBe(404);
  });

  it("are read on public addresses only", async () => {
    for (const url of ["https://127.0.0.1/", "https://169.254.169.254/latest/meta-data/", "https://10.0.0.1/"]) {
      for (const anyPage of [false, true]) expect(await answer(await shop({ url, anyPage })), url).toMatchObject({ status: 502, body: { error: expect.stringContaining("nicht erreichbar") } });
    }
    for (const url of ["file:///etc/passwd", "https://user:pass@shop.example/", "https://shop.example:8443/", "https://localhost/", "https://[::1]/", ""]) for (const anyPage of [false, true]) expect((await shop({ url, anyPage })).status, url).toBe(400);
    expect((await shop({ url: `https://shop.example/${"x".repeat(11_000)}` })).status).toBe(413);
    expect((await shop("{")).status).toBe(400);
  });

  it("answer with the finding or a clear reason", async () => {
    const finding = { name: "Hoodie", pictures: [], variants: [] };
    vi.mocked(lookUpShop).mockResolvedValueOnce(finding as never);
    expect(await answer(await shop({ url: "shop.example/p" }))).toEqual({ status: 200, body: finding });
    expect(vi.mocked(lookUpShop).mock.lastCall).toEqual([a.id, "https://shop.example/p", { color: null, anyPage: false }]);
    vi.mocked(lookUpShop).mockRejectedValueOnce(new ShopError("limit"));
    expect((await shop({ url: "https://shop.example/p" })).status).toBe(429);
  });
});

describe("another picture", () => {
  const swap = (itemId: string, fields: Fields, who = a) => sendForm("items/[id]/photo/route.ts", `items/${itemId}/photo`, fields, who);
  it("replaces only the picture", async () => {
    const [before, media] = [await rowOf(itemA), await mediaOf(itemA)];
    expect(await answer(await swap(itemA, { photo: picture }))).toEqual({ status: 200, body: { ok: true } });
    expect(await mediaOf(itemA)).not.toBe(media);
    const { version, updated_at, crop, ...rest } = await rowOf(itemA);
    expect(version).toBe(before.version + 1);
    expect(updated_at).not.toEqual(before.updated_at);
    expect(crop).toBeNull();
    expect(before).toMatchObject(rest);
  });
  it("keeps the old one when the new one cannot be used, and keeps strangers out", async () => {
    const media = await mediaOf(itemA);
    expect((await swap(itemA, { photo: Buffer.from("no picture") })).status).toBe(422);
    expect((await swap(itemA, { other: "x" })).status).toBe(400);
    expect((await swap(itemA, { photo: picture }, b)).status).toBe(404);
    expect((await swap("not-a-uuid", { photo: picture })).status).toBe(404);
    expect(await mediaOf(itemA)).toBe(media);
  });
});

describe("place search", () => {
  const places = (query: unknown, who = a) => sendJson("places/route.ts", "places", { query }, who);
  it("prefers the German postcode, sends nothing but the text and asks once for the same place", async () => {
    const service = await startMockWeather(0);
    env().geocodingUrl = `http://127.0.0.1:${service.port}`;
    try {
      const { status, body } = await answer(await places("10115"));
      expect(status).toBe(200);
      expect(body.places.map((p: { title: string }) => p.title)).toEqual(["10115 Berlin", "10115 Tallinn"]);
      expect(body.places[0]).toMatchObject({ latitude: 52.53, longitude: 13.38 });
      expect(JSON.stringify(service.state.searches)).not.toContain(a.id);
      expect(service.state.searches[0]).toMatchObject({ q: "10115", lang: "de" });
      const calls = service.state.calls;
      await places("10115", b);
      expect(service.state.calls).toBe(calls);
      service.state.down = true;
      const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
      expect(await answer(await places("Hamburg"))).toMatchObject({ status: 502, body: { code: "placesOffline" } });
      expect(quiet.mock.calls.flat().join()).not.toContain("Hamburg");
      quiet.mockRestore();
    } finally {
      await service.close();
    }
    for (const bad of ["x", "x".repeat(101), 7]) expect((await places(bad)).status).toBe(400);
  });
});

describe("product search", () => {
  it("stores what it found for this person only", async () => {
    vi.mocked(findProducts).mockResolvedValueOnce({ products: [{ url: "https://shop.example/hoodie", name: "Hoodie", brand: null, color: null }], sources: [], images: [] });
    vi.mocked(readShop).mockResolvedValueOnce({ name: "Hoodie Schwarz", brand: "Laufgut", material: null, priceCents: 4990, color: null, sku: null, gtin: null, imageUrls: [], variants: [] } as never);
    const found = await answer(await search({ query: "Laufgut Hoodie", itemId: itemA }));
    expect(found).toMatchObject({ status: 200, body: { candidates: [{ name: "Hoodie Schwarz", host: "shop.example" }] } });
    const searchId = found.body.id;
    expect(await answer(await judge({ searchId, itemId: itemA }))).toMatchObject({ status: 200, body: { candidates: [{ url: "https://shop.example/hoodie" }] } });
    expect((await judge({ searchId, itemId: itemA, photo: picture })).status).toBe(200);
    expect((await judge({ searchId, itemId: itemB }, b)).status).toBe(404);
    expect((await judge({ searchId, itemId: itemB })).status).toBe(404); // the own search, but a foreign photo
    expect((await judge({ searchId: "x", itemId: itemA })).status).toBe(400);
    expect((await judge({ searchId, itemId: itemA, photo: Buffer.from("no picture") })).status).toBe(422);
    await usePictureLimit();
    expect((await judge({ searchId, itemId: itemA })).status).toBe(429);
    expect((await search({ query: "anderes Teil" })).status).toBe(429);
  });

  it("refuses unusable questions and providers that cannot search", async () => {
    expect((await search({ query: "x" })).status).toBe(400);
    expect((await search("{")).status).toBe(400);
    expect((await search({ query: "x".repeat(6_000) })).status).toBe(413);
    expect((await search({ query: "Hoodie grau" })).status).toBe(502);
  });
});

describe("photo storage", () => {
  const files = () => readdirSync(process.env.MEDIA_ROOT!).sort();
  const show = (mediaId: string) => call(route("media/[id]/route.ts"), `${BASE}/api/media/${mediaId}?variant=full`, { cookie: b.cookie });

  it("says that the storage is full and keeps nothing", async () => {
    const before = files();
    const quota = env().mediaQuotaBytes;
    env().mediaQuotaBytes = 1;
    try {
      expect((await upload(b.cookie, picture)).status).toBe(507);
    } finally {
      env().mediaQuotaBytes = quota;
    }
    expect(files()).toEqual(before);
  });

  it("refuses a file that was changed on the disk, and treats a lost one as missing", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { itemId } = await (await upload(b.cookie, picture)).json();
    const mediaId = await mediaOf(itemId);
    const { rows } = await asAdmin((c) => c.query("SELECT file_name FROM app.media_variants WHERE media_id = $1 AND variant = 'full'", [mediaId]));
    const file = path.join(process.env.MEDIA_ROOT!, rows[0].file_name);
    expect((await show(mediaId)).status).toBe(200);
    writeFileSync(file, Buffer.alloc(500, 7));
    const broken = await show(mediaId);
    expect([broken.status, await broken.text()]).toEqual([500, ""]);
    rmSync(file);
    expect((await show(mediaId)).status).toBe(404);
    log.mockRestore();
  });
});
