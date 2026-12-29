// Signing in at OpenRouter through the real routes and the real action, up to the stored key.
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getUserAiClient } from "@/lib/ai/client";
import { readAiSettings, saveAiSettings } from "@/lib/ai/credentials";
import { openRouterWay } from "@/lib/ai/openrouter";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";
import { getProfile } from "@/lib/server/profile";
import { startMockProvider, type MockProvider } from "../support/mock-provider";

vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
vi.mock("@/lib/ai/address-policy", async (original) => {
  const real = await original<typeof import("@/lib/ai/address-policy")>();
  return { ...real, productionPolicy: () => ({ ...real.addressPolicy([]), isReleased: () => true, permits: () => true }) };
});
const { BASE, call, member, route } = await import("../support/http");
const { current } = await import("../support/request");
const { connectOpenRouterAction } = await import("@/app/actions/settings");

let openrouter: MockProvider;
let person: Awaited<ReturnType<typeof member>>;
const original = { baseUrl: env().baseUrl, openRouterUrl: env().openRouterUrl };
beforeAll(async () => {
  openrouter = await startMockProvider();
  env().openRouterUrl = new URL(openrouter.baseUrl).origin;
});
/** The page with the settings creates the profile before anybody can use the form. */
const newcomer = async (name: string) => { const who = await member(name); await runAsUser(who.id, (tx) => getProfile(tx, who.id, "de")); return who; };
beforeEach(async () => { person = await newcomer("router"); current.jar.clear(); openrouter.setMode("ok"); });
afterEach(() => { env().baseUrl = original.baseUrl; });
afterAll(async () => { Object.assign(env(), original); await openrouter.close(); });

const COOKIE = "garderobe.openrouter";
const visit = (url: string, who = person) => call(route(`openrouter/${url.includes("/callback") ? "callback" : "start"}/route.ts`), url, { cookie: who.cookie, origin: null });
const start = async (query = "") => (await visit(`${BASE}/api/openrouter/start${query}`)).headers.get("location")!;
const stored = (who = person) => runAsUser(who.id, (tx) => readAiSettings(tx, who.id));
const back = (page: string, result: string) => `${BASE}${page}?openrouter=${result}#ki`;
const come = async (url: string, who = person) => (await visit(url, who)).headers.get("location");

it("leaves with a proof instead of a secret, and comes back with a key that only the server sees", async () => {
  const url = await start();
  const asked = new URL(url).searchParams;
  expect(Object.fromEntries(asked)).toMatchObject({ callback_url: `${BASE}/api/openrouter/callback`, code_challenge_method: "S256", key_label: "OUTFITNOISE" });
  expect(current.jar.get(COOKIE)).not.toContain(asked.get("state"));
  const answer = await visit(openrouter.allowOpenRouter(url));
  expect([answer.status, answer.headers.get("location"), answer.headers.get("cache-control")]).toEqual([303, back("/einstellungen", "connected"), "no-store"]);
  expect(current.jar.size).toBe(0);
  expect(await stored()).toMatchObject({ access: "key", baseUrl: openRouterWay().baseUrl, hasKey: true, visionModel: "", textModel: "" });
  await (await getUserAiClient(person.id)).get("/models");
  expect(openrouter.requests.at(-1)!.headers.authorization).toMatch(/^Bearer sk-or-mock-/);
});

it("leads back to the start while somebody sets up, and keeps the models when the key is replaced", async () => {
  const { baseUrl } = openRouterWay();
  await runAsUser(person.id, (tx) => saveAiSettings(tx, person.id, { baseUrl, visionModel: "v", textModel: "t", imageModel: "", rerankEnabled: false, looksPhotos: true, productSearch: false, searchUsed: true, searchCountry: "AT", apiKey: "words-instead-of-a-key" }));
  expect(await come(openrouter.allowOpenRouter(await start("?start")))).toBe(back("/start/ki", "connected"));
  expect(await stored()).toMatchObject({ visionModel: "v", textModel: "t", rerankEnabled: false, looksPhotos: true, productSearch: false, searchCountry: "AT" });
});

it("takes only the answer to its own question, from the same person, once", async () => {
  const allowed = openrouter.allowOpenRouter(await start());
  const kept = current.jar.get(COOKIE)!;
  const forged = new URL(allowed);
  forged.searchParams.set("state", "somebody-else");
  expect(await come(forged.href)).toBe(back("/einstellungen", "attempt"));
  // The attempt is over after one answer, whatever it was.
  expect(await come(allowed)).toBe(back("/einstellungen", "attempt"));
  current.jar.set(COOKIE, kept);
  const other = await newcomer("router-other");
  expect(await come(allowed, other)).toBe(back("/einstellungen", "attempt"));
  expect([await stored(), await stored(other)]).toEqual([null, null]);
  current.jar.set(COOKIE, kept);
  expect(await come(allowed)).toBe(back("/einstellungen", "connected"));
  current.jar.set(COOKIE, kept);
  expect(await come(allowed)).toBe(back("/einstellungen", "refused"));
});

it("says when OpenRouter gave no access or does not answer, and stores nothing", async () => {
  await start();
  expect(await come(`${BASE}/api/openrouter/callback`)).toBe(back("/einstellungen", "denied"));
  const allowed = openrouter.allowOpenRouter(await start());
  openrouter.setMode("500");
  expect(await come(allowed)).toBe(back("/einstellungen", "failed"));
  expect(await stored()).toBeNull();
});

it("sends somebody without a session to the sign-in of the app", async () => {
  const answer = await call(route("openrouter/callback/route.ts"), `${BASE}/api/openrouter/callback?code=x`, { origin: null });
  expect(answer.headers.get("location")).toBe(`${BASE}/anmelden`);
  expect((await call(route("openrouter/start/route.ts"), `${BASE}/api/openrouter/start`, { origin: null })).status).toBe(401);
});

it.each([["https://closet.example", true], ["https://closet.example:3000", true], ["http://localhost:3200", true], ["https://closet.example:8443", false], ["http://192.168.1.20:3000", false]])("knows if OpenRouter leads back to %s", (baseUrl, comesBack) => {
  env().baseUrl = baseUrl;
  expect(openRouterWay().comesBack).toBe(comesBack);
});

it("takes the copied code where OpenRouter cannot lead back", async () => {
  env().baseUrl = "http://192.168.1.20:3000";
  const url = await start();
  expect(new URL(url).searchParams.has("callback_url")).toBe(false);
  const code = openrouter.allowOpenRouter(url);
  current.headers = new Headers({ cookie: person.cookie, "accept-language": "de" });
  expect(await connectOpenRouterAction("wrong")).toEqual({ ok: false, text: expect.stringContaining("Beginne neu") });
  expect(await connectOpenRouterAction(` ${code} `)).toMatchObject({ ok: true, value: { hasKey: true, baseUrl: openRouterWay().baseUrl } });
  expect(current.jar.size).toBe(0);
});
