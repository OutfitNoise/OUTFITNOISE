"use server";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { isLocale, LOCALE_COOKIE } from "@/i18n/config";
import { REGIONS } from "@/i18n/format";
import { getLocale, getT } from "@/i18n/server";
import { deleteAiSettings, saveAiSettings } from "@/lib/ai/credentials";
import { AiError } from "@/lib/ai/errors";
import { listModels, testConnection, type ConnectionTest } from "@/lib/ai/tasks";
import { auth } from "@/lib/auth/auth";
import { deleteAccount } from "@/lib/auth/delete-account";
import { hashToken, newToken } from "@/lib/auth/register";
import { getSessionUser, NotSignedInError, requireUserId } from "@/lib/auth/session";
import { throttle } from "@/lib/auth/throttle";
import { authPool } from "@/lib/db/pools";
import { profiles } from "@/lib/db/schema";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { isOccasion } from "@/lib/domain/day";
import { COUNTRY_CODES } from "@/lib/domain/product-search";
import { env } from "@/lib/env";
import { getProfile } from "@/lib/server/profile";
import { timeZoneAt } from "@/lib/server/weather";
import { isAppearanceMode, isThemeId } from "@/themes/registry";
import { rememberAppearance } from "@/themes/server";

const words = z.array(z.string().trim().min(1).max(40)).max(30);
const profileSchema = z.object({
  neverTerms: words,
  commute: z.enum(["bike", "walk", "transit", "car"]),
  defaultOccasion: z.string().refine(isOccasion),
  storeRatingPhotos: z.boolean(),
  place: z.object({
    name: z.string().max(120), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  }).nullable(),
});
export type ProfileInput = z.input<typeof profileSchema>;

export async function saveProfileAction(input: ProfileInput): Promise<{ ok: boolean; text: string }> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return { ok: false, text: (await getT())("errors.profileInvalid") };
  const { place, ...rest } = parsed.data;
  const before = await withUserTransaction((tx, userId) => getProfile(tx, userId));
  const moved = place && (place.latitude !== before.latitude || place.longitude !== before.longitude);
  // The weather service knows the time zone of a place. Without an answer the clock stays as it is.
  const timezone = moved ? await timeZoneAt(place.latitude, place.longitude) : null;
  await withUserTransaction(async (tx, userId) => {
    await tx.update(profiles).set({
      ...rest, updatedAt: new Date(), locationName: place?.name ?? null, latitude: place?.latitude ?? null,
      longitude: place?.longitude ?? null, ...(timezone ? { timezone } : {}),
    }).where(eq(profiles.userId, userId));
  });
  return { ok: true, text: (await getT())("common.saved") };
}

/** Works before the sign-in too: the cookie serves this browser, the profile every device. Nothing else changes. */
export async function setLocaleAction(locale: string): Promise<{ ok: boolean }> {
  if (!isLocale(locale)) return { ok: false };
  (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: true, secure: env().baseUrl.startsWith("https://") });
  if (await getSessionUser()) {
    await withUserTransaction(async (tx, userId) => {
      await getProfile(tx, userId, locale);
      await tx.update(profiles).set({ locale }).where(eq(profiles.userId, userId));
    });
  }
  return { ok: true };
}

/** The confirmed look. A preview never gets here. Only names from the registry are stored, for the signed-in person and nobody else. */
export async function applyAppearanceAction(theme: string, mode: string): Promise<{ ok: boolean }> {
  if (!isThemeId(theme) || !isAppearanceMode(mode)) return { ok: false };
  await withUserTransaction(async (tx, userId) => {
    await getProfile(tx, userId);
    await tx.update(profiles).set({ themeId: theme, appearanceMode: mode, themeUpdatedAt: new Date() }).where(eq(profiles.userId, userId));
  });
  await rememberAppearance({ theme, mode });
  return { ok: true };
}

const formatsSchema = z.object({
  region: z.enum(REGIONS), dateOrder: z.enum(["dmy", "mdy", "ymd"]), hourCycle: z.enum(["h23", "h12"]), units: z.enum(["metric", "imperial"]), temperature: z.enum(["celsius", "fahrenheit"]),
}).partial();
const timeZone = z.string().max(60).refine((zone) => { try { return !!new Intl.DateTimeFormat("en", { timeZone: zone }); } catch { return false; } });
/** A missing entry means: as usual in the region. */
export async function saveFormatsAction(input: z.input<typeof formatsSchema>, zone?: string): Promise<{ ok: boolean; text: string }> {
  const t = await getT();
  const [formats, timezone] = [formatsSchema.safeParse(input), timeZone.optional().safeParse(zone)];
  if (!formats.success || !timezone.success) return { ok: false, text: t("errors.profileInvalid") };
  await withUserTransaction(async (tx, userId) => {
    await getProfile(tx, userId);
    await tx.update(profiles).set({ formats: formats.data, ...(timezone.data && { timezone: timezone.data }), updatedAt: new Date() }).where(eq(profiles.userId, userId));
  });
  return { ok: true, text: t("common.saved") };
}

type Answer<T = null> = { ok: true; value: T } | { ok: false; text: string };
async function answer<T>(work: () => Promise<T>): Promise<Answer<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof AiError) return { ok: false, text: (await getT())(`aiErrors.${error.code}`) };
    throw error;
  }
}

const aiSchema = z.object({
  baseUrl: z.string().trim().min(1).max(500), visionModel: z.string().max(200), textModel: z.string().max(200), imageModel: z.string().max(200),
  rerankEnabled: z.boolean(), looksPhotos: z.boolean(), productSearch: z.boolean(), searchUsed: z.boolean(), searchCountry: z.enum(COUNTRY_CODES), apiKey: z.string().max(4096).nullable().optional(),
});
export async function saveAiAction(input: z.input<typeof aiSchema>) {
  const parsed = aiSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, text: (await getT())("errors.aiAddressMissing") };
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

export async function createInvitationAction(note: string, language?: string): Promise<{ url: string }> {
  const user = await requireOperator();
  // Chosen by the operator; their own language is the default.
  const locale = isLocale(language) ? language : await getLocale();
  const token = newToken();
  await authPool().query(
    "INSERT INTO auth.invitation (token_hash, note, created_by, locale, expires_at) VALUES ($1, $2, $3, $4, now() + interval '7 days')",
    [hashToken(token), z.string().trim().max(60).parse(note) || null, user.id, locale],
  );
  // Only the hash is stored, so the link can be shown exactly once. The token sits behind # and never reaches a log.
  return { url: `${env().baseUrl}/einladung?lang=${locale}#${token}` };
}
export async function revokeInvitationAction(invitationId: string) {
  await requireOperator();
  await authPool().query("UPDATE auth.invitation SET revoked_at = now() WHERE id = $1 AND used_at IS NULL", [z.uuid().parse(invitationId)]);
}

export async function deleteAccountAction(password: string): Promise<{ ok: boolean; text?: string }> {
  const user = await getSessionUser();
  if (!user) throw new NotSignedInError();
  if (!(await throttle("delete-account", 5, 300))) return { ok: false, text: (await getT())("errors.tooManyAttemptsLong") };
  const valid = await auth().api.verifyPassword({ body: { password: z.string().max(128).parse(password) }, headers: await headers() }).then((r) => r.status, () => false);
  if (!valid) return { ok: false, text: (await getT())("errors.deletePasswordWrong") };
  await deleteAccount(user.id);
  return { ok: true };
}
