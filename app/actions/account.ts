"use server";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { requestLocale } from "@/i18n/request";
import { translatorFor } from "@/i18n/translator";
import type { T } from "@/i18n/types";
import { auth } from "@/lib/auth/auth";
import { NAME, PASSWORD } from "@/lib/domain/account";
import { RESET_MINUTES } from "@/lib/auth/mail";
import { registerAccount, type Admission } from "@/lib/auth/register";
import { throttle } from "@/lib/auth/throttle";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";
import { getProfile } from "@/lib/server/profile";
import { DEFAULT_APPEARANCE, toAppearance } from "@/themes/registry";
import { rememberAppearance } from "@/themes/server";

export type FormState = { text: string; tone: "error" | "info" } | null;
const error = (text: string): FormState => ({ text, tone: "error" });

const registration = (t: T) => z.object({
  name: z.string().trim().min(1, t("errors.nameMissing")).max(NAME.max, t("errors.nameLong", NAME)),
  email: z.email(t("errors.emailIncomplete")),
  password: z.string().min(PASSWORD.min, t("errors.passwordShort", { min: PASSWORD.min })).max(PASSWORD.max, t("errors.passwordLong", { max: PASSWORD.max })),
});

async function signIn(email: string, password: string) {
  const { user } = await auth().api.signInEmail({ body: { email, password }, headers: await headers() });
  // From here on this browser shows the look of this account, also on the pages without one.
  const profile = await runAsUser(user.id, (tx) => getProfile(tx, user.id));
  await rememberAppearance(toAppearance(profile.themeId, profile.appearanceMode) ?? DEFAULT_APPEARANCE);
}

async function register(form: FormData, admission: Admission, refused: "setupCodeWrong" | "invitationInvalid"): Promise<FormState> {
  const locale = await requestLocale();
  const t = translatorFor(locale);
  if (!(await throttle("register", 10, 600))) return error(t("errors.tooManyAttempts"));
  const parsed = registration(t).safeParse(Object.fromEntries(form));
  if (!parsed.success) return error(parsed.error.issues[0].message);
  const result = await registerAccount({ admission, ...parsed.data });
  if (!result.ok) return error(result.error === "email_taken" ? t("errors.emailTaken") : t(`errors.${refused}`));
  // The language of this page is the first choice of the new person.
  await runAsUser(result.userId, (tx) => getProfile(tx, result.userId, locale));
  await signIn(parsed.data.email, parsed.data.password);
  redirect("/");
}

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  return register(form, { kind: "setup", code: String(form.get("code") ?? "") }, "setupCodeWrong");
}
export async function joinAction(_: FormState, form: FormData): Promise<FormState> {
  return register(form, { kind: "invitation", token: String(form.get("token") ?? "") }, "invitationInvalid");
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const t = await getT();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  // Server-side calls bypass Better Auth's own limiter, so both the address and the account are limited here.
  if (!(await throttle("sign-in", 10, 60)) || !(await throttle(`sign-in:${email.slice(0, 100)}`, 5, 60))) return error(t("errors.tooManyAttempts"));
  try {
    await signIn(email, String(form.get("password") ?? ""));
  } catch (e) {
    if (e instanceof APIError) return error(t("errors.credentialsWrong"));
    throw e;
  }
  redirect("/");
}

export async function requestResetAction(_: FormState, form: FormData): Promise<FormState> {
  const t = await getT();
  if (!env().smtpUrl) return error(t("errors.noMail"));
  if (!(await throttle("reset", 3, 300))) return error(t("errors.tooManyAttempts"));
  await auth().api.requestPasswordReset({ body: { email: String(form.get("email") ?? "").trim().toLowerCase(), redirectTo: "/passwort/neu" } }).catch(() => {});
  return { text: t("auth.info.resetSent", { minutes: RESET_MINUTES }), tone: "info" };
}
export async function resetAction(_: FormState, form: FormData): Promise<FormState> {
  const t = await getT();
  if (!(await throttle("reset-confirm", 5, 300))) return error(t("errors.tooManyAttempts"));
  const password = String(form.get("password") ?? "");
  if (password.length < PASSWORD.min) return error(t("errors.passwordShort", { min: PASSWORD.min }));
  try {
    await auth().api.resetPassword({ body: { newPassword: password, token: String(form.get("token") ?? "") } });
  } catch (e) {
    if (e instanceof APIError) return error(t("errors.resetLinkInvalid"));
    throw e;
  }
  redirect("/anmelden?neu=1");
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  const t = await getT();
  if (!(await throttle("change-password", 5, 60))) return error(t("errors.tooManyAttempts"));
  const next = String(form.get("next") ?? "");
  if (next.length < PASSWORD.min) return error(t("errors.newPasswordShort", { min: PASSWORD.min }));
  try {
    await auth().api.changePassword({ body: { currentPassword: String(form.get("current") ?? ""), newPassword: next, revokeOtherSessions: true }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return error(t("errors.currentPasswordWrong"));
    throw e;
  }
  return { text: t("auth.info.passwordChanged"), tone: "info" };
}
export async function signOutAction() {
  await auth().api.signOut({ headers: await headers() });
}
export async function signOutOthersAction() {
  await auth().api.revokeOtherSessions({ headers: await headers() });
}
