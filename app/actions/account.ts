"use server";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import { registerAccount, type Admission } from "@/lib/auth/register";
import { throttle } from "@/lib/auth/throttle";
import { env } from "@/lib/env";

export type FormState = { text: string; tone: "error" | "info" } | null;
const error = (text: string): FormState => ({ text, tone: "error" });
const BUSY = "Zu viele Versuche. Warte eine Minute.";

const registration = z.object({
  name: z.string().trim().min(1, "Trag einen Namen ein.").max(60),
  email: z.email("Diese E-Mail-Adresse ist nicht vollständig."),
  password: z.string().min(10, "Das Passwort braucht mindestens 10 Zeichen.").max(128),
});

async function signIn(email: string, password: string) {
  await auth().api.signInEmail({ body: { email, password }, headers: await headers() });
}

async function register(form: FormData, admission: Admission, refused: string): Promise<FormState> {
  if (!(await throttle("register", 10, 600))) return error(BUSY);
  const parsed = registration.safeParse(Object.fromEntries(form));
  if (!parsed.success) return error(parsed.error.issues[0].message);
  const result = await registerAccount({ admission, ...parsed.data });
  if (!result.ok) return error(result.error === "email_taken" ? "Für diese E-Mail-Adresse gibt es schon ein Konto." : refused);
  await signIn(parsed.data.email, parsed.data.password);
  redirect("/");
}

export async function setupAction(_: FormState, form: FormData): Promise<FormState> {
  return register(form, { kind: "setup", code: String(form.get("code") ?? "") }, "Dieser Einrichtungscode stimmt nicht oder wurde schon benutzt.");
}
export async function joinAction(_: FormState, form: FormData): Promise<FormState> {
  return register(form, { kind: "invitation", token: String(form.get("token") ?? "") }, "Diese Einladung ist abgelaufen oder wurde schon benutzt. Bitte um einen neuen Link.");
}

export async function signInAction(_: FormState, form: FormData): Promise<FormState> {
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  // Server-side calls bypass Better Auth's own limiter, so both the address and the account are limited here.
  if (!(await throttle("sign-in", 10, 60)) || !(await throttle(`sign-in:${email.slice(0, 100)}`, 5, 60))) return error(BUSY);
  try {
    await signIn(email, String(form.get("password") ?? ""));
  } catch (e) {
    if (e instanceof APIError) return error("E-Mail-Adresse oder Passwort stimmt nicht.");
    throw e;
  }
  redirect("/");
}

export async function requestResetAction(_: FormState, form: FormData): Promise<FormState> {
  if (!env().smtpUrl) return error("Diese Installation verschickt keine E-Mails. Der Betreiber kann dein Passwort auf dem Server zurücksetzen.");
  if (!(await throttle("reset", 3, 300))) return error(BUSY);
  await auth().api.requestPasswordReset({ body: { email: String(form.get("email") ?? "").trim().toLowerCase(), redirectTo: "/passwort/neu" } }).catch(() => {});
  return { text: "Wenn es ein Konto mit dieser Adresse gibt, ist eine E-Mail unterwegs. Der Link gilt 30 Minuten.", tone: "info" };
}
export async function resetAction(_: FormState, form: FormData): Promise<FormState> {
  if (!(await throttle("reset-confirm", 5, 300))) return error(BUSY);
  const password = String(form.get("password") ?? "");
  if (password.length < 10) return error("Das Passwort braucht mindestens 10 Zeichen.");
  try {
    await auth().api.resetPassword({ body: { newPassword: password, token: String(form.get("token") ?? "") } });
  } catch (e) {
    if (e instanceof APIError) return error("Dieser Link ist abgelaufen oder wurde schon benutzt. Fordere einen neuen an.");
    throw e;
  }
  redirect("/anmelden?neu=1");
}

export async function changePasswordAction(_: FormState, form: FormData): Promise<FormState> {
  if (!(await throttle("change-password", 5, 60))) return error(BUSY);
  const next = String(form.get("next") ?? "");
  if (next.length < 10) return error("Das neue Passwort braucht mindestens 10 Zeichen.");
  try {
    await auth().api.changePassword({ body: { currentPassword: String(form.get("current") ?? ""), newPassword: next, revokeOtherSessions: true }, headers: await headers() });
  } catch (e) {
    if (e instanceof APIError) return error("Das bisherige Passwort stimmt nicht.");
    throw e;
  }
  return { text: "Passwort geändert. Alle anderen Geräte sind abgemeldet.", tone: "info" };
}
export async function signOutAction() {
  await auth().api.signOut({ headers: await headers() });
}
export async function signOutOthersAction() {
  await auth().api.revokeOtherSessions({ headers: await headers() });
}
