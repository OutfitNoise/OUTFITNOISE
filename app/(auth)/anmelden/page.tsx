import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { Field, Input, Message } from "@/components/ui";
import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { setupIsOpen } from "@/lib/auth/register";
import { getSessionUser } from "@/lib/auth/session";

export const generateMetadata = titled("signIn");
export default async function SignIn({ searchParams }: { searchParams: Promise<{ neu?: string }> }) {
  if (await getSessionUser()) redirect("/");
  if (await setupIsOpen()) redirect("/einrichten");
  const t = await getT();
  return (
    <>
      <h1 className="ornament">{t("auth.signIn.title")}</h1>
      {(await searchParams).neu && <Message tone="ok" className="mt-3">{t("auth.signIn.passwordReady")}</Message>}
      <AuthForm action={signInAction} submit={t("auth.signIn.submit")}>
        <Field label={t("auth.email")}><Input name="email" type="email" autoComplete="username" required /></Field>
        <Field label={t("auth.password")}><Input name="password" type="password" autoComplete="current-password" required /></Field>
      </AuthForm>
      <Link href="/passwort" className="mt-4 inline-flex min-h-11 items-center self-start text-small link">{t("auth.signIn.forgot")}</Link>
    </>
  );
}
