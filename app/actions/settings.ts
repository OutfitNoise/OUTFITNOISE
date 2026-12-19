"use server";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { deleteAiSettings, saveAiSettings } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { listModels, testConnection, type ConnectionTest } from "@/lib/ai/tasks";
import { auth } from "@/lib/auth/auth";
import { deleteAccount } from "@/lib/auth/delete-account";
import { hashToken, newToken } from "@/lib/auth/register";
import { getSessionUser, NotSignedInError, requireUserId } from "@/lib/auth/session";
import { throttle } from "@/lib/auth/throttle";
import { authPool } from "@/lib/db/pools";
import { learnedPreferences, profiles } from "@/lib/db/schema";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { isOccasion } from "@/lib/domain/day";
import { env } from "@/lib/env";
import { getProfile } from "@/lib/server/profile";

const words = z.array(z.string().trim().min(1).max(40)).max(30);
const profileSchema = z.object({
  displayName: z.string().trim().max(60),
  styleText: z.string().trim().max(600),
  styleTags: words, favoriteColors: words, neverTerms: words,
  contrast: z.int().min(-2).max(2),
  commute: z.enum(["bike", "walk", "transit", "car"]),
  defaultOccasion: z.string().refine(isOccasion),
  storeRatingPhotos: z.boolean(),
  place: z.object({
    name: z.string().max(120), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), timezone: z.string().max(60),
  }).nullable(),
});
export type ProfileInput = z.input<typeof profileSchema>;

export async function saveProfileAction(input: ProfileInput): Promise<{ ok: boolean; text: string }> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, text: "Eine Angabe ist zu lang oder ungültig." };
  const { place, ...rest } = parsed.data;
  await withUserTransaction(async (tx, userId) => {
    await getProfile(tx, userId);
    await tx.update(profiles).set({
      ...rest, updatedAt: new Date(), locationName: place?.name ?? null, latitude: place?.latitude ?? null,
      longitude: place?.longitude ?? null, ...(place ? { timezone: place.timezone } : {}),
    }).where(eq(profiles.userId, userId));
  });
  return { ok: true, text: "Gespeichert." };
}

export async function setPreferenceAction(key: string, change: "mute" | "unmute" | "delete") {
  const parsedKey = z.string().min(1).max(120).parse(key);
  await withUserTransaction((tx) =>
    change === "delete"
      ? tx.delete(learnedPreferences).where(eq(learnedPreferences.key, parsedKey))
      : tx.update(learnedPreferences).set({ muted: change === "mute" }).where(eq(learnedPreferences.key, parsedKey)),
  );
}

type Answer<T = null> = { ok: true; value: T } | { ok: false; text: string };
async function answer<T>(work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof AiError) return { ok: false, text: error.message };
    throw error;
  }
}

const aiSchema = z.object({
  baseUrl: z.string().trim().min(1).max(500), visionModel: z.string().max(200), textModel: z.string().max(200),
  rerankEnabled: z.boolean(), apiKey: z.string().max(4096).nullable().optional(),
});
export async function saveAiAction(input: z.input<typeof aiSchema>) {
  const parsed = aiSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, text: "Trage eine vollständige Adresse ein." };
  return answer(() => withUserTransaction((tx, userId) => saveAiSettings(tx, userId, parsed.data)));
}
export async function deleteAiAction() {
  await withUserTransaction((tx, userId) => deleteAiSettings(tx, userId));
}
export async function listModelsAction(): Promise<Answer<string[]>> {
  const userId = await requireUserId();
  return answer(() => listModels(userId));
}
export async function testAiAction(): Promise<Answer<ConnectionTest>> {
  const userId = await requireUserId();
  return answer(() => testConnection(userId));
}

async function requireOperator() {
  const user = await getSessionUser();
  if (user?.role !== "operator") throw new NotSignedInError();
  return user;
}

export async function createInvitationAction(note: string): Promise<{ url: string }> {
  const user = await requireOperator();
  const token = newToken();
  await authPool().query(
    "INSERT INTO auth.invitation (token_hash, note, created_by, expires_at) VALUES ($1, $2, $3, now() + interval '7 days')",
    [hashToken(token), z.string().trim().max(60).parse(note) || null, user.id],
  );
  // Only the hash is stored, so the link can be shown exactly once. The token sits behind # and never reaches a log.
  return { url: `${env().baseUrl}/einladung#${token}` };
}
export async function revokeInvitationAction(invitationId: string) {
  await requireOperator();
  await authPool().query("UPDATE auth.invitation SET revoked_at = now() WHERE id = $1 AND used_at IS NULL", [z.uuid().parse(invitationId)]);
}

export async function deleteAccountAction(password: string): Promise<{ ok: boolean; text?: string }> {
  const user = await getSessionUser();
  if (!user) throw new NotSignedInError();
  if (!(await throttle("delete-account", 5, 300))) return { ok: false, text: "Zu viele Versuche. Warte fünf Minuten." };
  const valid = await auth().api.verifyPassword({ body: { password: z.string().max(128).parse(password) }, headers: await headers() }).then((r) => r.status, () => false);
  if (!valid) return { ok: false, text: "Das Passwort stimmt nicht. Es wurde nichts gelöscht." };
  await deleteAccount(user.id);
  return { ok: true };
}
