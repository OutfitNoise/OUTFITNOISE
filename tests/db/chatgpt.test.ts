// The ChatGPT plan of a person: signing in, renewing, signing out, and which way the app takes.
import { randomBytes } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { finishSignIn, planToken, signOut, startSignIn } from "@/lib/ai/chatgpt";
import { getUserAiClient } from "@/lib/ai/client";
import { chooseAiAccess, deleteAiSettings, readAiSettings, readAiSetup, saveAiSettings, saveChatGptSettings } from "@/lib/ai/credentials";
import { findProducts, listModels, removeBackground, testConnection } from "@/lib/ai/tasks";
import { chatgptAccounts } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";
import { startMockChatGpt, type MockChatGpt } from "../support/mock-chatgpt";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { asAdmin, createTestUser } from "../support/users";

// Production can never reach loopback, where the mocks listen.
vi.mock("@/lib/ai/address-policy", async (original) => {
  const real = await original<typeof import("@/lib/ai/address-policy")>();
  return { ...real, productionPolicy: () => ({ ...real.addressPolicy([]), isReleased: () => true, permits: () => true }) };
});

let openai: MockChatGpt;
let provider: MockProvider;
const original = { chatgpt: env().chatgpt, aiKeys: env().aiKeys };
beforeAll(async () => {
  [openai, provider] = await Promise.all([startMockChatGpt(), startMockProvider()]);
  env().chatgpt = { authUrl: openai.authUrl, apiUrl: openai.apiUrl };
});
const usual = { answering: "ok" as const, expiresIn: 3600, tokenStatus: 200, revokeStatus: 200, claims: {}, tokenDelayMs: 0, modelsStatus: 200 };
beforeEach(() => { Object.assign(openai.state, usual); openai.calls.length = 0; });
afterEach(() => { env().aiKeys = original.aiKeys; vi.restoreAllMocks(); });
afterAll(async () => { env().chatgpt = original.chatgpt; await Promise.all([openai.close(), provider.close()]); });

type Allow = Parameters<MockChatGpt["allow"]>[1];
async function connect(user: string, { allow, fresh }: { allow?: Allow; fresh?: boolean } = {}) {
  const { url, attempt } = await startSignIn(user, { fresh });
  await finishSignIn(user, { pasted: openai.allow(url, allow), stored: attempt });
}
const account = (user: string) => asAdmin(async (c) => (await c.query("SELECT * FROM app.chatgpt_accounts WHERE user_id = $1", [user])).rows[0]);
const setup = (user: string) => runAsUser(user, (tx) => readAiSetup(tx, user));
const active = (user: string) => runAsUser(user, (tx) => readAiSettings(tx, user));
const search = { productSearch: true, searchUsed: false, searchCountry: "DE" };
const keyForm = () => ({ baseUrl: provider.baseUrl, visionModel: "mock-vision", textModel: "mock-text", imageModel: "", rerankEnabled: true, looksPhotos: false, ...search, apiKey: "words-instead-of-a-key" });
const saveKey = (user: string) => runAsUser(user, (tx) => saveAiSettings(tx, user, keyForm()));

describe("signing in", () => {
  it("stores the access encrypted, uses the plan from then on and keeps the key provider", async () => {
    const user = await createTestUser();
    await saveKey(user);
    await connect(user);
    const row = await account(user);
    expect(row).toMatchObject({ state: "connected", subject: "account-1" });
    const token = await planToken(user);
    expect(token).toMatch(/^access-/);
    expect(row.ciphertext.toString("utf8")).not.toContain("access-");
    expect(await active(user)).toMatchObject({ access: "chatgpt", baseUrl: openai.apiUrl, imageModel: "", productSearch: true, hasKey: false });
    expect((await setup(user)).provider).toMatchObject({ baseUrl: provider.baseUrl, hasKey: true, textModel: "mock-text" });
  });

  it("asks OpenAI for exactly what it needs, and with the same registration the next time", async () => {
    const [user, other] = [await createTestUser(), await createTestUser()];
    const ask = async (who: string, fresh = false) => Object.fromEntries(new URL((await startSignIn(who, { fresh })).url).searchParams);
    const first = await ask(user);
    expect(first).toMatchObject({ client_id: "dynamic_agent_client", agent_name_hint: "OUTFITNOISE", response_type: "code", redirect_uri: "http://127.0.0.1:14551/auth/callback", code_challenge_method: "S256", resource: "https://api.openai.com/v1" });
    expect(first.scope.split(" ")).toContain("chatgpt.tokens.use.direct");
    expect(first.ext_agent_host_id).toMatch(/^urn:uuid:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect((await ask(other)).ext_agent_host_id).toBe(first.ext_agent_host_id);
    await connect(user);
    const { client_id } = await account(user);
    const again = await ask(user);
    expect([again.client_id, again.agent_name_hint]).toEqual([client_id, undefined]);
    expect((await ask(user, true)).client_id).toBe("dynamic_agent_client");
  });

  it("accepts the address as browsers copy it, without http:// and with spaces around", async () => {
    const user = await createTestUser();
    const { url, attempt } = await startSignIn(user);
    await finishSignIn(user, { pasted: `  ${openai.allow(url).replace("http://", "")}\n`, stored: attempt });
    expect(await account(user)).toMatchObject({ state: "connected" });
  });

  it("refuses every address that is not the answer to its own question, before anything goes to OpenAI", async () => {
    const [user, other] = [await createTestUser(), await createTestUser()];
    const { url, attempt } = await startSignIn(user);
    const good = openai.allow(url);
    const foreign = await startSignIn(other);
    const tries: [string, string | undefined, string][] = [
      ["", attempt, "address"], ["https://evil.example/auth/callback?code=x", attempt, "address"], [good.replace("127.0.0.1", "localhost"), attempt, "address"], [good.replace(/&?code=[^&]+/, ""), attempt, "address"],
      [good.replace(/state=[^&]+/, "state=wrong"), attempt, "attempt"], [good, undefined, "attempt"], [good, "1.a.b.c", "attempt"], [openai.allow(foreign.url), foreign.attempt, "attempt"], [good, foreign.attempt, "attempt"],
      [openai.allow(url, { error: "access_denied" }), attempt, "denied"], [openai.allow(url, { error: "server_error" }), attempt, "refused"],
    ];
    for (const [pasted, stored, problem] of tries) await expect(finishSignIn(user, { pasted, stored }), `${problem}: ${pasted}`).rejects.toMatchObject({ name: "SignInError", problem });
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
    await expect(finishSignIn(user, { pasted: good, stored: attempt })).rejects.toMatchObject({ problem: "attempt" });
    expect(openai.calls).toEqual([]);
    expect(await account(user)).toBeUndefined();
  });

  it("stores nothing without the permission for the plan or with a wrong proof, and gives the access back", async () => {
    const user = await createTestUser();
    const before = openai.open();
    await expect(connect(user, { allow: { scope: "openid profile email offline_access" } })).rejects.toMatchObject({ problem: "permission" });
    for (const claims of [{ nonce: "other" }, { aud: "someone-else" }, { iss: "https://evil.example" }, { exp: 1000 }]) {
      openai.state.claims = claims;
      await expect(connect(user), JSON.stringify(claims)).rejects.toMatchObject({ problem: "refused" });
    }
    expect(openai.open()).toBe(before);
    expect(await account(user)).toBeUndefined();
    expect((await setup(user)).access).toBe("key");
  });

  it("does not swap the account behind somebody's back, but does when asked to", async () => {
    const user = await createTestUser();
    await connect(user);
    await runAsUser(user, (tx) => saveChatGptSettings(tx, user, { visionModel: "plan-old", textModel: "plan-old", rerankEnabled: true, looksPhotos: true, ...search }));
    await signOut(user);
    await expect(connect(user, { allow: { subject: "account-2" } })).rejects.toMatchObject({ problem: "account" });
    expect(await account(user)).toMatchObject({ state: "disconnected", subject: "account-1" });
    await connect(user);
    expect(await account(user)).toMatchObject({ state: "connected", text_model: "plan-old" });
    await signOut(user);
    await connect(user, { allow: { subject: "account-2" }, fresh: true });
    expect(await account(user)).toMatchObject({ state: "connected", subject: "account-2", text_model: "" });
  });

  it("ends the older access at OpenAI when two tabs sign in side by side, and keeps the newer one", async () => {
    const user = await createTestUser();
    const before = openai.open();
    const tabs = [await startSignIn(user), await startSignIn(user)];
    for (const { url, attempt } of tabs) await finishSignIn(user, { pasted: openai.allow(url), stored: attempt });
    const ended = openai.calls.filter((c) => c.path.endsWith("/revoke"));
    expect(ended).toHaveLength(1);
    expect(ended[0].form!.client_id).not.toBe((await account(user)).client_id);
    expect(openai.open()).toBe(before + 1);
    expect(await planToken(user)).toMatch(/^access-/);
    // The next sign-in uses the same registration, so there is nothing to end.
    await connect(user);
    expect(openai.calls.filter((c) => c.path.endsWith("/revoke"))).toHaveLength(1);
  });

  it("stays signed in when OpenAI does not confirm the end of the older access", async () => {
    const user = await createTestUser();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await connect(user);
    openai.state.revokeStatus = 400;
    await connect(user, { allow: { subject: "account-2" }, fresh: true });
    expect(await account(user)).toMatchObject({ state: "connected", subject: "account-2" });
    expect(await planToken(user)).toMatch(/^access-/);
    expect(warn.mock.calls).toEqual([["chatgpt did not confirm the end of a replaced access"]]);
  });
});

describe("renewing", () => {
  it("happens once, however many questions wait for it", async () => {
    const user = await createTestUser();
    openai.state.expiresIn = 0;
    await connect(user);
    Object.assign(openai.state, { expiresIn: 3600, tokenDelayMs: 300 });
    const tokens = await Promise.all(Array.from({ length: 6 }, () => planToken(user)));
    expect(new Set(tokens).size).toBe(1);
    expect(openai.tokenCalls("refresh_token")).toBe(1);
    expect(await planToken(user)).toBe(tokens[0]);
    expect(await planToken(user, tokens[0])).not.toBe(tokens[0]);
    expect(openai.tokenCalls("refresh_token")).toBe(2);
  });

  it("goes on with a token that still works when OpenAI cannot be reached, and never forgets the sign-in for that", async () => {
    const user = await createTestUser();
    openai.state.expiresIn = 120;
    await connect(user);
    const { iv } = await account(user);
    openai.state.tokenStatus = 503;
    const token = await planToken(user);
    await expect(planToken(user, token)).rejects.toMatchObject({ code: "provider_error" });
    expect(await account(user)).toMatchObject({ state: "connected", iv, renewing_until: null });
    openai.state.tokenStatus = 200;
    expect(await planToken(user, token)).toMatch(/^access-/);
  });

  it("asks for a new sign-in when OpenAI has ended the access, and says so without details", async () => {
    const user = await createTestUser();
    await saveKey(user);
    await connect(user);
    openai.endAccess({ forGood: true });
    const log = vi.spyOn(console, "warn").mockImplementation(() => {});
    await runAsUser(user, (tx) => saveChatGptSettings(tx, user, { visionModel: "plan-new", textModel: "plan-new", rerankEnabled: true, looksPhotos: false, ...search }));
    expect(await testConnection(user, "chatgpt")).toEqual({ text: "plan_sign_in", vision: "plan_sign_in" });
    expect(await account(user)).toMatchObject({ state: "expired", ciphertext: null, expires_at: null });
    expect(log.mock.calls).toEqual([["chatgpt sign-in has ended", { reason: "invalid_grant" }]]);
    // The key next to it costs money, so nobody is moved there.
    await expect((await getUserAiClient(user)).get("/models")).rejects.toMatchObject({ code: "plan_sign_in" });
    expect(provider.requests).toEqual([]);
  });

  it("takes over from a renewal that died, and does not bring back an access that was ended meanwhile", async () => {
    const user = await createTestUser();
    openai.state.expiresIn = 0;
    await connect(user);
    await runAsUser(user, (tx) => tx.update(chatgptAccounts).set({ renewingUntil: sql`now() - interval '1 second'` }).where(eq(chatgptAccounts.userId, user)));
    openai.state.tokenDelayMs = 400;
    const before = openai.open();
    const waiting = expect(planToken(user)).rejects.toMatchObject({ code: "plan_sign_in" });
    await vi.waitFor(() => expect(openai.tokenCalls("refresh_token")).toBe(1));
    await signOut(user);
    await waiting;
    expect(await account(user)).toMatchObject({ state: "disconnected", ciphertext: null });
    expect(openai.open()).toBe(before - 1);
  });

  it("moves to the new key of the installation, and asks for a new sign-in when the old one is lost", async () => {
    const user = await createTestUser();
    await connect(user);
    const [oldKey, newKey] = [original.aiKeys.keys.get(1)!, randomBytes(32)];
    env().aiKeys = { current: 2, keys: new Map([[2, newKey], [1, oldKey]]) };
    await planToken(user);
    expect(await account(user)).toMatchObject({ key_version: 2 });
    env().aiKeys = { current: 3, keys: new Map([[3, randomBytes(32)]]) };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(planToken(user)).rejects.toMatchObject({ code: "plan_sign_in" });
    expect(log.mock.calls).toEqual([["chatgpt tokens cannot be decrypted", { keyVersion: 2 }]]);
    expect(await account(user)).toMatchObject({ state: "expired" });
  });
});

describe("signing out", () => {
  it("ends the access here and at OpenAI, and says when OpenAI did not confirm", async () => {
    const user = await createTestUser();
    const before = openai.open();
    await connect(user);
    expect(await signOut(user)).toBe(true);
    expect(openai.open()).toBe(before);
    await expect(planToken(user)).rejects.toMatchObject({ code: "plan_sign_in" });
    expect(await signOut(user)).toBe(true);
    await connect(user);
    openai.state.revokeStatus = 503;
    openai.calls.length = 0;
    expect(await signOut(user)).toBe(false);
    expect(openai.calls.filter((c) => c.path.endsWith("/revoke"))).toHaveLength(2);
    expect(await account(user)).toMatchObject({ state: "disconnected", ciphertext: null });
  });
});

describe("two ways to an AI", () => {
  it("lists the models that see, newest first, and tests the plan without touching the other way", async () => {
    const user = await createTestUser();
    await saveKey(user);
    await connect(user);
    expect(await listModels(user, "chatgpt")).toEqual([{ id: "plan-new", name: "Plan New" }, { id: "plan-old", name: "plan-old" }]);
    expect(await testConnection(user, "chatgpt")).toEqual({ text: "not_configured", vision: "not_configured" });
    await runAsUser(user, (tx) => saveChatGptSettings(tx, user, { visionModel: "plan-new", textModel: "plan-old", rerankEnabled: true, looksPhotos: false, ...search }));
    expect(await testConnection(user, "chatgpt")).toEqual({ text: "ok", vision: "ok" });
    expect(provider.requests).toEqual([]);
    expect(await listModels(user, "key")).toEqual(["mock-text", "mock-vision"].map((id) => ({ id, name: id })));
    openai.state.modelsStatus = 503;
    await expect(listModels(user, "chatgpt")).rejects.toMatchObject({ code: "provider_error" });
    openai.state.answering = "limit";
    expect(await testConnection(user, "chatgpt")).toEqual({ text: "plan_limit", vision: "plan_limit" });
  });

  it("searches online with the plan, with what the person allowed for either way, but does not edit pictures", async () => {
    const user = await createTestUser();
    await connect(user);
    await runAsUser(user, (tx) => saveChatGptSettings(tx, user, { visionModel: "plan-new", textModel: "plan-old", rerankEnabled: true, looksPhotos: false, productSearch: true, searchUsed: true, searchCountry: "AT" }));
    expect(await active(user)).toMatchObject({ productSearch: true, searchUsed: true, searchCountry: "AT" });
    expect((await findProducts(user, { query: "Bandshop Hoodie", country: "AT", used: true, without: [] })).products).toMatchObject([{ url: "https://shop.example/hoodie" }]);
    expect(openai.calls.at(-1)!.body).toMatchObject({ model: "plan-old", tools: [{ type: "web_search" }] });
    await expect(removeBackground(user, Buffer.from("x"))).rejects.toMatchObject({ code: "not_configured" });
  });

  it("changes only when the person says so", async () => {
    const user = await createTestUser();
    const choose = (access: "key" | "chatgpt") => runAsUser(user, (tx) => chooseAiAccess(tx, user, access));
    await expect(choose("chatgpt")).rejects.toMatchObject({ code: "plan_sign_in" });
    await connect(user);
    await expect(choose("key")).rejects.toMatchObject({ code: "not_configured" });
    await saveKey(user);
    expect(await active(user)).toMatchObject({ access: "chatgpt" });
    await choose("key");
    expect(await active(user)).toMatchObject({ access: "key", baseUrl: provider.baseUrl });
    await choose("chatgpt");
    // Signed out: no AI at all, instead of a key that costs money.
    await signOut(user);
    expect(await active(user)).toBeNull();
    await expect(getUserAiClient(user)).rejects.toMatchObject({ code: "not_configured" });
    // Saving a provider now is the wish to use it.
    await saveKey(user);
    expect(await active(user)).toMatchObject({ access: "key" });
  });

  it("removes the key provider without disturbing the plan", async () => {
    const user = await createTestUser();
    await saveKey(user);
    await connect(user);
    const remove = () => runAsUser(user, (tx) => deleteAiSettings(tx, user));
    await remove();
    expect(await setup(user)).toMatchObject({ access: "chatgpt", provider: null, chatgpt: { state: "connected" } });
    await saveKey(user);
    await runAsUser(user, (tx) => chooseAiAccess(tx, user, "key"));
    await remove();
    expect(await setup(user)).toMatchObject({ access: "key", provider: null, chatgpt: { state: "connected" } });
    expect(await active(user)).toBeNull();
  });
});
