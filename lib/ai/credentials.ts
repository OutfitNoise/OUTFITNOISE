import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { AiError } from "@/lib/ai/errors";
import { assertProviderUrl } from "@/lib/ai/safe-fetch";
import { aad, open, seal } from "@/lib/crypto/seal";
import { aiCredentials, aiSettings, chatgptAccounts } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

/** `key`: a provider with its address and key. `chatgpt`: the person's own ChatGPT plan. */
export type AiAccess = "key" | "chatgpt";
export type PublicAiSettings = {
  access: AiAccess;
  baseUrl: string;
  visionModel: string;
  textModel: string;
  /** Removes backgrounds. Empty: never. */
  imageModel: string;
  hasKey: boolean;
  keyLast4: string | null;
  rerankEnabled: boolean;
  /** The looks of the AI also see pictures of the pieces. */
  looksPhotos: boolean;
} & SearchSettings;
/** Online search for products: allowed at all, with second-hand offers, and where the person shops. */
type SearchSettings = { productSearch: boolean; searchUsed: boolean; searchCountry: string };

export type AiSettingsInput = {
  baseUrl: string;
  visionModel: string;
  textModel: string;
  /** Removes backgrounds. Empty: never. */
  imageModel: string;
  rerankEnabled: boolean;
  looksPhotos: boolean;
  /** undefined keeps the stored key (only while the address stays the same), null removes it. */
  apiKey?: string | null;
} & SearchSettings;

/** Settings plus the decrypted key. Never leaves the server and never goes into a log or an error. */
export type ProviderAccess = { baseUrl: string; visionModel: string; textModel: string; imageModel: string; apiKey: string | null };

/** Short keys would give away too much of themselves. */
const MIN_LENGTH_FOR_LAST4 = 12;

export type ChatGptAccount = { state: "connected" | "expired" | "disconnected"; visionModel: string; textModel: string };
/** Both ways as they are stored, and the one in use. */
export type AiSetup = { access: AiAccess; provider: PublicAiSettings | null; chatgpt: ChatGptAccount | null; /** What the AI may do, whichever way it takes. */ allowed: AllowedToAi };
type AllowedToAi = { rerankEnabled: boolean; looksPhotos: boolean } & SearchSettings;

const binding = (userId: string, baseUrl: string, keyVersion: number) => aad("ai-key", userId, baseUrl, keyVersion);

/** What the app works with right now. Nobody is moved to the other way without asking, because a key costs money per question. */
export async function readAiSettings(tx: Tx, userId: string): Promise<PublicAiSettings | null> {
  const { access, provider, chatgpt, allowed } = await readAiSetup(tx, userId);
  if (access === "key") return provider;
  if (!chatgpt || chatgpt.state === "disconnected") return null;
  const { visionModel, textModel } = chatgpt;
  // The plan does not edit pictures.
  return { access, baseUrl: env().chatgpt.apiUrl, visionModel, textModel, imageModel: "", hasKey: false, keyLast4: null, ...allowed };
}

export async function readAiSetup(tx: Tx, userId: string): Promise<AiSetup> {
  const [chatgpt = null] = await tx.select({ state: chatgptAccounts.state, visionModel: chatgptAccounts.visionModel, textModel: chatgptAccounts.textModel }).from(chatgptAccounts).where(eq(chatgptAccounts.userId, userId));
  const [row] = await tx
    .select({
      access: aiSettings.access,
      baseUrl: aiSettings.baseUrl,
      visionModel: aiSettings.visionModel,
      textModel: aiSettings.textModel,
      imageModel: aiSettings.imageModel,
      hasKey: sql<boolean>`${aiCredentials.userId} IS NOT NULL`,
      keyLast4: aiSettings.keyLast4,
      rerankEnabled: aiSettings.rerankEnabled,
      looksPhotos: aiSettings.looksPhotos,
      productSearch: aiSettings.productSearch,
      searchUsed: aiSettings.searchUsed,
      searchCountry: aiSettings.searchCountry,
    })
    .from(aiSettings)
    .leftJoin(
      aiCredentials,
      and(eq(aiCredentials.userId, aiSettings.userId), eq(aiCredentials.boundBaseUrl, aiSettings.baseUrl)),
    )
    .where(eq(aiSettings.userId, userId));
  return {
    access: row?.access ?? "key", provider: row?.baseUrl ? { ...row, access: "key" } : null, chatgpt,
    allowed: {
      rerankEnabled: row?.rerankEnabled ?? true, looksPhotos: row?.looksPhotos ?? false,
      productSearch: row?.productSearch ?? true, searchUsed: row?.searchUsed ?? false, searchCountry: row?.searchCountry ?? "DE",
    },
  };
}

/** Switches between two ways that are both ready. */
export async function chooseAiAccess(tx: Tx, userId: string, access: AiAccess): Promise<void> {
  const { provider, chatgpt } = await readAiSetup(tx, userId);
  if (access === "key" ? !provider : chatgpt?.state !== "connected") throw new AiError(access === "key" ? "not_configured" : "plan_sign_in");
  await tx.insert(aiSettings).values({ userId, baseUrl: "", rerankEnabled: true, access }).onConflictDoUpdate({ target: aiSettings.userId, set: { access } });
}

export async function saveChatGptSettings(tx: Tx, userId: string, input: { visionModel: string; textModel: string } & AllowedToAi): Promise<void> {
  const [visionModel, textModel] = [input.visionModel, input.textModel].map((name) => name.trim().slice(0, 200));
  await tx.update(chatgptAccounts).set({ visionModel, textModel, updatedAt: sql`now()` }).where(eq(chatgptAccounts.userId, userId));
  const { rerankEnabled, looksPhotos, productSearch, searchUsed, searchCountry } = input;
  const allowed = { rerankEnabled, looksPhotos, productSearch, searchUsed, searchCountry, updatedAt: sql`now()` };
  await tx.insert(aiSettings).values({ userId, baseUrl: "", ...allowed }).onConflictDoUpdate({ target: aiSettings.userId, set: allowed });
}

export async function saveAiSettings(tx: Tx, userId: string, input: AiSettingsInput): Promise<PublicAiSettings> {
  const apiKey = input.apiKey?.trim() || (input.apiKey === undefined ? undefined : null);
  // Anything else cannot be sent as a header anyway.
  if (apiKey && !/^[\x21-\x7e]{1,4096}$/.test(apiKey)) throw new AiError("unauthorized");
  const values = {
    baseUrl: assertProviderUrl(input.baseUrl),
    visionModel: input.visionModel.trim().slice(0, 200),
    textModel: input.textModel.trim().slice(0, 200),
    imageModel: input.imageModel.trim().slice(0, 200),
    rerankEnabled: input.rerankEnabled,
    looksPhotos: input.looksPhotos,
    productSearch: input.productSearch,
    searchUsed: input.searchUsed,
    searchCountry: input.searchCountry,
    updatedAt: sql`now()`,
  };
  const { chatgpt } = await readAiSetup(tx, userId);
  // A plan that is in use stays in use. After signing out of it, a new provider is the wish to go on with that one.
  const access = !chatgpt || chatgpt.state === "disconnected" ? { access: "key" as const } : {};
  // The database trigger drops the key as well when the address changes; a key must never depend on one guard alone.
  const [previous] = await tx
    .select({ baseUrl: aiSettings.baseUrl })
    .from(aiSettings)
    .where(eq(aiSettings.userId, userId))
    .for("update");
  if (previous && previous.baseUrl !== values.baseUrl) await deleteAiKey(tx, userId);
  await tx.insert(aiSettings).values({ userId, ...values, ...access }).onConflictDoUpdate({ target: aiSettings.userId, set: { ...values, ...access } });
  if (apiKey === null) await deleteAiKey(tx, userId);
  if (apiKey) await storeKey(tx, userId, values.baseUrl, apiKey);
  return (await readAiSetup(tx, userId)).provider!;
}

export async function deleteAiKey(tx: Tx, userId: string): Promise<void> {
  await tx.delete(aiCredentials).where(eq(aiCredentials.userId, userId));
  await tx.update(aiSettings).set({ keyLast4: null }).where(eq(aiSettings.userId, userId));
}

/** Removes the provider with its key. What a ChatGPT plan in use needs stays. */
export async function deleteAiSettings(tx: Tx, userId: string): Promise<void> {
  await deleteAiKey(tx, userId);
  await tx.delete(aiSettings).where(and(eq(aiSettings.userId, userId), eq(aiSettings.access, "key")));
  await tx.update(aiSettings).set({ baseUrl: "", visionModel: "", textModel: "", imageModel: "" }).where(eq(aiSettings.userId, userId));
}

function sealKey(userId: string, baseUrl: string, apiKey: string) {
  const { current, keys } = env().aiKeys;
  const sealed = seal(keys.get(current)!, Buffer.from(apiKey, "utf8"), binding(userId, baseUrl, current));
  return { ...sealed, boundBaseUrl: baseUrl, keyVersion: current };
}

async function storeKey(tx: Tx, userId: string, baseUrl: string, apiKey: string): Promise<void> {
  const row = sealKey(userId, baseUrl, apiKey);
  await tx.insert(aiCredentials).values({ userId, ...row }).onConflictDoUpdate({ target: aiCredentials.userId, set: row });
  const keyLast4 = apiKey.length >= MIN_LENGTH_FOR_LAST4 ? apiKey.slice(-4) : null;
  await tx.update(aiSettings).set({ keyLast4 }).where(eq(aiSettings.userId, userId));
}

/** Decrypts. Only lib/ai/client.ts may import this (checked by tests/unit/ai/boundaries.test.ts). */
export async function loadProviderAccess(tx: Tx, userId: string): Promise<ProviderAccess | null> {
  const { provider } = await readAiSetup(tx, userId);
  if (!provider) return null;
  const { baseUrl, visionModel, textModel, imageModel } = provider;
  const [row] = await tx.select().from(aiCredentials).where(eq(aiCredentials.userId, userId));
  if (!row) return { baseUrl, visionModel, textModel, imageModel, apiKey: null };

  const { current, keys } = env().aiKeys;
  let apiKey: string;
  try {
    // The address comes from the settings the call will use, not from the credential row.
    apiKey = open(keys.get(row.keyVersion)!, row, binding(userId, baseUrl, row.keyVersion)).toString("utf8");
  } catch {
    console.error("ai key cannot be decrypted", { keyVersion: row.keyVersion });
    throw new AiError("unauthorized");
  }
  if (row.keyVersion !== current) {
    // Moves old rows to the current key so that the previous one can be retired. The iv keeps a newer key untouched.
    await tx
      .update(aiCredentials)
      .set(sealKey(userId, baseUrl, apiKey))
      .where(and(eq(aiCredentials.userId, userId), eq(aiCredentials.iv, row.iv)));
  }
  return { baseUrl, visionModel, textModel, imageModel, apiKey };
}
