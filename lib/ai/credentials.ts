import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { AiError } from "@/lib/ai/errors";
import { assertProviderUrl } from "@/lib/ai/safe-fetch";
import { aad, open, seal } from "@/lib/crypto/seal";
import { aiCredentials, aiSettings } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";

export type PublicAiSettings = {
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

const binding = (userId: string, baseUrl: string, keyVersion: number) => aad("ai-key", userId, baseUrl, keyVersion);

export async function readAiSettings(tx: Tx, userId: string): Promise<PublicAiSettings | null> {
  const [row] = await tx
    .select({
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
  return row ?? null;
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
  // The database trigger drops the key as well when the address changes; a key must never depend on one guard alone.
  const [previous] = await tx
    .select({ baseUrl: aiSettings.baseUrl })
    .from(aiSettings)
    .where(eq(aiSettings.userId, userId))
    .for("update");
  if (previous && previous.baseUrl !== values.baseUrl) await deleteAiKey(tx, userId);
  await tx.insert(aiSettings).values({ userId, ...values }).onConflictDoUpdate({ target: aiSettings.userId, set: values });
  if (apiKey === null) await deleteAiKey(tx, userId);
  if (apiKey) await storeKey(tx, userId, values.baseUrl, apiKey);
  return (await readAiSettings(tx, userId))!;
}

export async function deleteAiKey(tx: Tx, userId: string): Promise<void> {
  await tx.delete(aiCredentials).where(eq(aiCredentials.userId, userId));
  await tx.update(aiSettings).set({ keyLast4: null }).where(eq(aiSettings.userId, userId));
}

/** Removes the provider; the key goes with it through the foreign key. */
export async function deleteAiSettings(tx: Tx, userId: string): Promise<void> {
  await tx.delete(aiSettings).where(eq(aiSettings.userId, userId));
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
  const settings = await readAiSettings(tx, userId);
  if (!settings) return null;
  const { baseUrl, visionModel, textModel, imageModel } = settings;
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
