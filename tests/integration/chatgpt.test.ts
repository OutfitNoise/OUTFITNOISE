// The ChatGPT plan through the real route and the real actions, as the settings use them.
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { getUserAiClient } from "@/lib/ai/client";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";
import { getProfile } from "@/lib/server/profile";
import { startMockChatGpt, type MockChatGpt } from "../support/mock-chatgpt";
import { asAdmin } from "../support/users";

vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
vi.mock("@/lib/ai/address-policy", async (original) => {
  const real = await original<typeof import("@/lib/ai/address-policy")>();
  return { ...real, productionPolicy: () => ({ ...real.addressPolicy([]), isReleased: () => true, permits: () => true }) };
});
const { BASE, call, member, PASSWORD, route } = await import("../support/http");
const { current } = await import("../support/request");
const settings = await import("@/app/actions/settings");

let openai: MockChatGpt;
let person: Awaited<ReturnType<typeof member>>;
const START = `${BASE}/api/chatgpt/start`;
const visit = () => { current.headers = new Headers({ cookie: person.cookie, "accept-language": "de" }); };
const start = (url = START) => call(route("chatgpt/start/route.ts"), url, { cookie: person.cookie, origin: null });
const account = () => asAdmin(async (c) => (await c.query("SELECT state, vision_model, text_model FROM app.chatgpt_accounts WHERE user_id = $1", [person.id])).rows[0]);
beforeAll(async () => {
  openai = await startMockChatGpt();
  env().chatgpt = { authUrl: openai.authUrl, apiUrl: openai.apiUrl };
});
afterAll(() => openai.close());
beforeEach(async () => {
  person = await member("plan");
  // The settings page does this before anybody can use the form.
  await runAsUser(person.id, (tx) => getProfile(tx, person.id, "de"));
  current.jar.clear();
  Object.assign(openai.state, { modelsStatus: 200, revokeStatus: 200 });
  openai.calls.length = 0;
});

async function connect() {
  const answer = await start();
  expect(answer.status).toBe(302);
  visit();
  return settings.connectChatGptAction(openai.allow(answer.headers.get("location")!));
}

it("leads to OpenAI without leaving a trace of the attempt that a script or a log could read", async () => {
  const answer = await start();
  expect(answer.headers.get("cache-control")).toBe("no-store");
  expect(answer.headers.get("referrer-policy")).toBe("no-referrer");
  const { searchParams } = new URL(answer.headers.get("location")!);
  const [[name, value]] = [...current.jar];
  expect(name).toBe("garderobe.chatgpt");
  for (const secret of [searchParams.get("state")!, searchParams.get("nonce")!]) expect(value).not.toContain(secret);
});

it("connects, chooses the newest model and answers with the plan", async () => {
  expect(await connect()).toEqual({ ok: true, value: null });
  expect(current.jar.size).toBe(0);
  expect(await account()).toEqual({ state: "connected", vision_model: "plan-new", text_model: "plan-new" });
  visit();
  expect(await settings.testAiAction("chatgpt")).toEqual({ ok: true, value: { text: "ok", vision: "ok" } });
  expect(await settings.saveChatGptAction({ visionModel: "plan-old", textModel: "plan-new", rerankEnabled: false, looksPhotos: false, productSearch: true, searchUsed: false, searchCountry: "DE" })).toEqual({ ok: true, value: null });
  expect((await getUserAiClient(person.id)).modelName("vision")).toBe("plan-old");
  // A second sign-in keeps what the person has chosen.
  await settings.disconnectChatGptAction();
  await connect();
  expect(await account()).toEqual({ state: "connected", vision_model: "plan-old", text_model: "plan-new" });
});

it("explains a wrong address and lets the person try again with the same attempt", async () => {
  const { headers } = await start();
  visit();
  expect(await settings.connectChatGptAction("https://chatgpt.com/")).toEqual({ ok: false, text: expect.stringContaining("nicht die richtige Adresse") });
  expect(await settings.connectChatGptAction(openai.allow(headers.get("location")!))).toEqual({ ok: true, value: null });
});

it("stays connected when the list of models does not come", async () => {
  openai.state.modelsStatus = 503;
  expect(await connect()).toEqual({ ok: true, value: null });
  expect(await account()).toEqual({ state: "connected", vision_model: "", text_model: "" });
  expect(await settings.chooseAiAccessAction("key")).toEqual({ ok: false, text: expect.stringContaining("kein KI-Anbieter") });
});

it("leaves the access out of the download, and ends it when the account is deleted, even if OpenAI is silent", async () => {
  await connect();
  const data = await (await call(route("export/route.ts"), `${BASE}/api/export`, { cookie: person.cookie })).text();
  expect(data).toContain('"access": "chatgpt"');
  expect(data).not.toMatch(/oaiapp_|account-1|ciphertext|person@account\.example/);
  openai.state.revokeStatus = 503;
  visit();
  expect(await settings.deleteAccountAction(PASSWORD)).toEqual({ ok: true });
  expect(openai.calls.filter((c) => c.path.endsWith("/revoke")).length).toBeGreaterThan(0);
  expect(await account()).toBeUndefined();
});
