import "server-only";
import { productionPolicy, type AddressPolicy } from "@/lib/ai/address-policy";
import { challenge, openAttempt, sealAttempt, secret } from "@/lib/ai/attempt";
import { readAiSetup, saveAiSettings, type PublicAiSettings } from "@/lib/ai/credentials";
import type { OpenRouterResult } from "@/lib/ai/openrouter-result";
import { createSafeFetch } from "@/lib/ai/safe-fetch";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

/**
 * Signing in at OpenRouter instead of copying a key. The result is an ordinary key of the person, which they can limit and
 * delete there. https://openrouter.ai/docs/guides/overview/auth/oauth
 */

/** `comesBack`: OpenRouter leads back only to https on these ports or to the person's own computer. Otherwise it shows a code to copy. */
export function openRouterWay(): { baseUrl: string; comesBack: boolean } {
  const { protocol, hostname, port } = new URL(env().baseUrl);
  const comesBack = ["localhost", "127.0.0.1"].includes(hostname) || (protocol === "https:" && ["", "3000"].includes(port));
  return { baseUrl: `${env().openRouterUrl}/api/v1`, comesBack };
}

/** The pages with the AI settings. Never an address from the request. */
const PAGES = { settings: "/einstellungen", start: "/start/ki" } as const;
type Page = keyof typeof PAGES;
type Attempt = { state: string; verifier: string; page: Page };

export function startOpenRouter(userId: string, page: Page): { url: string; attempt: string } {
  const attempt: Attempt = { state: secret(), verifier: secret(), page };
  const url = new URL(`${env().openRouterUrl}/auth`);
  url.search = new URLSearchParams({
    ...(openRouterWay().comesBack && { callback_url: `${env().baseUrl}/api/openrouter/callback`, state: attempt.state }),
    code_challenge: challenge(attempt.verifier), code_challenge_method: "S256", key_label: "OUTFITNOISE",
  }).toString();
  return { url: url.href, attempt: sealAttempt("openrouter-attempt", userId, attempt) };
}

/** Where the browser goes after the sign-in, with the result for the page to explain. */
export const backTo = (userId: string, stored: string | undefined, result: OpenRouterResult) =>
  `${env().baseUrl}${PAGES[openAttempt<Attempt>("openrouter-attempt", userId, stored)?.page ?? "settings"]}?openrouter=${result}#ki`;

type Finished = { result: "connected"; settings: PublicAiSettings } | { result: Exclude<OpenRouterResult, "connected"> };
/** `state` is what came back with the browser. A code that somebody copied by hand has none. */
export async function finishOpenRouter(userId: string, { code, state, stored }: { code: string; state?: string | null; stored: string | undefined }, policy: AddressPolicy = productionPolicy()): Promise<Finished> {
  const attempt = openAttempt<Attempt>("openrouter-attempt", userId, stored);
  if (!attempt) return { result: "attempt" };
  if (!code) return { result: "denied" };
  if (state !== undefined && state !== attempt.state) return { result: "attempt" };
  const { baseUrl } = openRouterWay();
  const response = await createSafeFetch(policy, { timeoutMs: 15_000 })(`${baseUrl}/auth/keys`, {
    method: "POST", headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({ code, code_verifier: attempt.verifier, code_challenge_method: "S256" }),
  }).catch(() => null);
  if (!response || response.status >= 500 || response.status === 429) return { result: "failed" };
  const { key: apiKey } = ((await response.json().catch(() => null)) ?? {}) as { key?: unknown };
  if (!response.ok || typeof apiKey !== "string" || !apiKey) return { result: "refused" };
  const settings = await runAsUser(userId, async (tx) => {
    const { provider, allowed } = await readAiSetup(tx, userId);
    const { visionModel, textModel, imageModel } = provider?.baseUrl === baseUrl ? provider : { visionModel: "", textModel: "", imageModel: "" };
    return saveAiSettings(tx, userId, { ...allowed, baseUrl, visionModel, textModel, imageModel, apiKey });
  });
  return { result: "connected", settings };
}
