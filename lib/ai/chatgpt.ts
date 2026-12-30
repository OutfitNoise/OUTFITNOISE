import "server-only";
import { createHmac } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { and, eq, sql } from "drizzle-orm";
import { createLocalJWKSet, jwtVerify, type JSONWebKeySet } from "jose";
import { productionPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { challenge, openAttempt, openJson, sealAttempt, sealJson, secret } from "@/lib/ai/attempt";
import { CHATGPT_CALLBACK, SignInError } from "@/lib/ai/chatgpt-errors";
import { AiError } from "@/lib/ai/errors";
import { createSafeFetch } from "@/lib/ai/safe-fetch";
import { aiSettings, chatgptAccounts } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

/**
 * "Sign in with ChatGPT": a person uses their own Plus or Pro plan instead of an API key. OpenAI sends the browser back to an
 * address on the person's own computer, where nothing listens. A server cannot be reached there, so the person copies that
 * address and pastes it into OUTFITNOISE. https://developers.openai.com describes the addresses and fields used here.
 */

const RESOURCE = "https://api.openai.com/v1";
const PLAN_SCOPE = "chatgpt.tokens.use.direct";
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
const REQUEST_MS = 15_000;
/** Longer than one renewal can take, so that a second one starts only when the first has died. */
const LEASE_SECONDS = 30;
/** Renews a little early, or a token ends while the question is on its way. */
const EARLY_MS = 5 * 60_000;
const LOST_FOR_GOOD = new Set(["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired", "refresh_token_invalidated", "refresh_token_reused"]);

const authFetch = (policy: AddressPolicy) => createSafeFetch(policy, { timeoutMs: REQUEST_MS });

/** OpenAI wants one lasting id per installation. It follows from the secret of the installation, so there is nothing to store. */
function installationId(): string {
  const bytes = createHmac("sha256", env().authSecret).update("chatgpt installation").digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  return `urn:uuid:${bytes.toString("hex").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5")}`;
}

// ---- Sign-in ----

type Attempt = { state: string; nonce: string; verifier: string; clientId?: string };

/** Where to send the browser, and what has to be remembered until the person comes back. `fresh` is for another ChatGPT account. */
export async function startSignIn(userId: string, { fresh = false } = {}): Promise<{ url: string; attempt: string }> {
  const [known] = await runAsUser(userId, (tx) => tx.select({ clientId: chatgptAccounts.clientId }).from(chatgptAccounts).where(eq(chatgptAccounts.userId, userId)));
  const attempt: Attempt = { state: secret(), nonce: secret(), verifier: secret(), ...(known && !fresh && { clientId: known.clientId }) };
  const url = new URL(`${env().chatgpt.authUrl}/api/accounts/authorize`);
  url.search = new URLSearchParams({
    ...(attempt.clientId ? { client_id: attempt.clientId } : { client_id: "dynamic_agent_client", agent_name_hint: "OUTFITNOISE" }),
    ext_agent_host_id: installationId(), response_type: "code", redirect_uri: CHATGPT_CALLBACK, scope: SCOPE, resource: RESOURCE, state: attempt.state, nonce: attempt.nonce,
    code_challenge_method: "S256", code_challenge: challenge(attempt.verifier),
  }).toString();
  return { url: url.href, attempt: sealAttempt("chatgpt-attempt", userId, attempt) };
}

/** Takes only the answer to our own question. Browsers like to hide "http://" when an address is copied. */
function readCallback(pasted: string, attempt: Attempt): { code: string; clientId: string } {
  const text = pasted.trim();
  const url = URL.parse(text.startsWith("127.0.0.1:") ? `http://${text}` : text);
  if (!url || url.origin + url.pathname !== CHATGPT_CALLBACK) throw new SignInError("address");
  const get = (name: string) => url.searchParams.get(name);
  if (get("state") !== attempt.state) throw new SignInError("attempt");
  if (get("error")) throw new SignInError(get("error") === "access_denied" ? "denied" : "refused");
  const [code, clientId] = [get("code"), get("client_id") ?? attempt.clientId];
  if (!code || !clientId || clientId.length > 200) throw new SignInError("address");
  if (attempt.clientId && attempt.clientId !== clientId) throw new SignInError("refused");
  return { code, clientId };
}

type Tokens = { access: string; refresh: string };
type Granted = Tokens & { expiresAt: Date; scope: string; idToken: string };
/** Either the tokens, or the name of the error OpenAI gave. Throws an AiError when there is no usable answer. */
async function askForTokens(form: Record<string, string>, policy: AddressPolicy): Promise<Granted | { refused: string }> {
  const response = await authFetch(policy)(`${env().chatgpt.authUrl}/api/accounts/oauth/token`, {
    method: "POST", body: new URLSearchParams({ ...form, resource: RESOURCE }).toString(), headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded" },
  });
  const body = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (response.status >= 500 || response.status === 429 || !body) throw new AiError("provider_error");
  if (!response.ok) {
    const { error } = body as { error?: string | { code?: string } };
    return { refused: String(typeof error === "object" ? error?.code : error) };
  }
  if (typeof body.access_token !== "string" || typeof body.refresh_token !== "string") throw new AiError("provider_error");
  const seconds = typeof body.expires_in === "number" ? body.expires_in : 3600;
  return { access: body.access_token, refresh: body.refresh_token, expiresAt: new Date(Date.now() + seconds * 1000), scope: String(body.scope ?? ""), idToken: String(body.id_token ?? "") };
}

/** Ends the access at OpenAI. The second try is for a short trouble in between. */
async function revoke(clientId: string, refresh: string, policy: AddressPolicy): Promise<boolean> {
  for (const wait of [0, 1000]) {
    await sleep(wait);
    const response = await authFetch(policy)(`${env().chatgpt.authUrl}/api/accounts/oauth/revoke`, {
      method: "POST", body: new URLSearchParams({ token: refresh, token_type_hint: "refresh_token", client_id: clientId }).toString(), headers: { "content-type": "application/x-www-form-urlencoded" },
    }).catch(() => null);
    if (response?.ok) return true;
    if (response && response.status < 500) return false;
  }
  return false;
}

async function readIdentity(idToken: string, clientId: string, nonce: string, policy: AddressPolicy): Promise<string> {
  const { authUrl } = env().chatgpt;
  const response = await authFetch(policy)(`${authUrl}/.well-known/jwks.json`, { headers: { accept: "application/json" } });
  const keys = (await response.json().catch(() => null)) as JSONWebKeySet | null;
  if (!response.ok || !keys) throw new AiError("provider_error");
  try {
    const { payload } = await jwtVerify(idToken, createLocalJWKSet(keys), { issuer: authUrl, audience: clientId, requiredClaims: ["sub", "exp"], clockTolerance: 30 });
    if (payload.nonce === nonce && payload.sub && payload.sub.length <= 300) return payload.sub;
  } catch {
    // The reason would name the account.
  }
  throw new SignInError("refused");
}

const sealTokens = (userId: string, clientId: string, { access, refresh, expiresAt }: Granted) => ({ ...sealJson({ access, refresh }, "chatgpt-tokens", userId, clientId), expiresAt, renewingUntil: null, updatedAt: new Date() });

/** Signs in with the address the person pasted. Nothing is stored unless everything fits, and what OpenAI gave out until then is given back. */
export async function finishSignIn(userId: string, { pasted, stored }: { pasted: string; stored: string | undefined }, policy: AddressPolicy = productionPolicy()): Promise<void> {
  const attempt = openAttempt<Attempt>("chatgpt-attempt", userId, stored);
  if (!attempt) throw new SignInError("attempt");
  const { code, clientId } = readCallback(pasted, attempt);
  const granted = await askForTokens({ grant_type: "authorization_code", client_id: clientId, code, code_verifier: attempt.verifier, redirect_uri: CHATGPT_CALLBACK }, policy);
  if ("refused" in granted) throw new SignInError("refused");
  let replaced: { clientId: string; refresh: string } | null;
  try {
    const subject = await readIdentity(granted.idToken, clientId, attempt.nonce, policy);
    if (!granted.scope.split(" ").includes(PLAN_SCOPE)) throw new SignInError("permission");
    replaced = await runAsUser(userId, async (tx) => {
      const [before] = await tx.select().from(chatgptAccounts).where(eq(chatgptAccounts.userId, userId)).for("update");
      if (before && attempt.clientId && before.subject !== subject) throw new SignInError("account");
      const row = { state: "connected" as const, clientId, subject, ...sealTokens(userId, clientId, granted), ...(before && before.subject !== subject && { visionModel: "", textModel: "" }) };
      await tx.insert(chatgptAccounts).values({ userId, ...row }).onConflictDoUpdate({ target: chatgptAccounts.userId, set: row });
      // Signing in is the wish to use the plan. A provider with a key stays stored and can be chosen again.
      await tx.insert(aiSettings).values({ userId, baseUrl: "", rerankEnabled: true, access: "chatgpt" }).onConflictDoUpdate({ target: aiSettings.userId, set: { access: "chatgpt" } });
      // The same registration stays in use, and ending its old token could end the new one with it.
      const old = before && before.clientId !== clientId ? readTokens(before) : null;
      return old && { clientId: before.clientId, refresh: old.refresh };
    });
  } catch (error) {
    await revoke(clientId, granted.refresh, policy);
    throw error;
  }
  // Two first sign-ins side by side, or another account: nobody could end the older access here any more.
  if (replaced && !(await revoke(replaced.clientId, replaced.refresh, policy))) console.warn("chatgpt did not confirm the end of a replaced access");
}

/** Forgets the tokens first, so that no question goes out any more. False: OpenAI did not confirm the end of the access. */
export async function signOut(userId: string, policy: AddressPolicy = productionPolicy()): Promise<boolean> {
  const left = await runAsUser(userId, async (tx) => {
    const [row] = await tx.select().from(chatgptAccounts).where(eq(chatgptAccounts.userId, userId)).for("update");
    if (!row) return null;
    const tokens = readTokens(row);
    await forget(tx, userId, "disconnected");
    return tokens && { clientId: row.clientId, refresh: tokens.refresh };
  });
  return left ? revoke(left.clientId, left.refresh, policy) : true;
}

// ---- Tokens ----

type Account = typeof chatgptAccounts.$inferSelect;
const forget = (tx: Tx, userId: string, state: "expired" | "disconnected") =>
  tx.update(chatgptAccounts).set({ state, ciphertext: null, iv: null, authTag: null, keyVersion: null, expiresAt: null, renewingUntil: null, updatedAt: new Date() }).where(eq(chatgptAccounts.userId, userId));

function readTokens({ userId, clientId, ciphertext, iv, authTag, keyVersion }: Account): Tokens | null {
  if (!ciphertext || !iv || !authTag || keyVersion === null) return null;
  try {
    return openJson<Tokens>({ ciphertext, iv, authTag, keyVersion }, "chatgpt-tokens", userId, clientId);
  } catch {
    console.error("chatgpt tokens cannot be decrypted", { keyVersion });
    return null;
  }
}

/**
 * The token for the next question, renewed if it is about to end or if OpenAI no longer accepted `rejected`. A renewal uses up
 * the refresh token, so one request does it and the others wait for the result. No transaction stays open meanwhile.
 * Only lib/ai/client.ts may import this (checked by tests/unit/ai/boundaries.test.ts).
 */
export async function planToken(userId: string, rejected: string | null = null, policy: AddressPolicy = productionPolicy()): Promise<string> {
  for (const start = Date.now(); Date.now() - start < REQUEST_MS + 5_000; await sleep(300)) {
    const found = await runAsUser(userId, async (tx) => {
      const [row] = await tx.select({ row: chatgptAccounts, free: sql<boolean>`coalesce(renewing_until < now(), true)` }).from(chatgptAccounts).where(eq(chatgptAccounts.userId, userId)).for("update");
      const tokens = row && readTokens(row.row);
      if (!tokens) {
        // Stored, but unreadable: the key for it is gone, so only a new sign-in helps.
        if (row?.row.state === "connected") await forget(tx, userId, "expired");
        return { ended: true };
      }
      const left = tokens.access === rejected ? 0 : row.row.expiresAt!.getTime() - Date.now();
      // Also after a change of ENCRYPTION_KEY, so that the previous one can be retired.
      if (left > EARLY_MS && row.row.keyVersion === env().aiKeys.current) return { access: tokens.access };
      const usable = left > 0 ? tokens.access : null;
      if (!row.free) return { access: usable };
      await tx.update(chatgptAccounts).set({ renewingUntil: sql`now() + make_interval(secs => ${LEASE_SECONDS})` }).where(eq(chatgptAccounts.userId, userId));
      return { renew: { clientId: row.row.clientId, iv: row.row.iv!, refresh: tokens.refresh, usable } };
    });
    if (found.ended) throw new AiError("plan_sign_in");
    if (found.renew) return renew(userId, found.renew, policy);
    if (found.access) return found.access;
  }
  throw new AiError("timeout");
}

async function renew(userId: string, { clientId, iv, refresh, usable }: { clientId: string; iv: Buffer; refresh: string; usable: string | null }, policy: AddressPolicy): Promise<string> {
  /** Only while nobody has signed out or signed in again in the meantime. */
  const same = and(eq(chatgptAccounts.userId, userId), eq(chatgptAccounts.iv, iv));
  let granted: Awaited<ReturnType<typeof askForTokens>>;
  try {
    granted = await askForTokens({ grant_type: "refresh_token", client_id: clientId, refresh_token: refresh }, policy);
    // An error that says nothing about the sign-in must not end it.
    if ("refused" in granted && !LOST_FOR_GOOD.has(granted.refused)) throw new AiError("provider_error");
  } catch (error) {
    await runAsUser(userId, (tx) => tx.update(chatgptAccounts).set({ renewingUntil: null }).where(same));
    if (usable) return usable;
    throw error;
  }
  if ("refused" in granted) {
    console.warn("chatgpt sign-in has ended", { reason: granted.refused });
    await runAsUser(userId, async (tx) => {
      const [still] = await tx.select({ iv: chatgptAccounts.iv }).from(chatgptAccounts).where(same).for("update");
      if (still) await forget(tx, userId, "expired");
    });
    throw new AiError("plan_sign_in");
  }
  const row = sealTokens(userId, clientId, granted);
  const stored = await runAsUser(userId, (tx) => tx.update(chatgptAccounts).set(row).where(same).returning({ userId: chatgptAccounts.userId }));
  if (stored.length) return granted.access;
  await revoke(clientId, granted.refresh, policy);
  throw new AiError("plan_sign_in");
}
