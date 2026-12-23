import Link from "next/link";
import { requestResetAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { Field, Input } from "@/components/ui";
import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { env } from "@/lib/env";

export const generateMetadata = titled("forgotPassword");
export default async function ForgotPassword() {
  const t = await getT();
  return (
    <>
      <h1 className="ornament">{t("auth.forgot.title")}</h1>
      {env().smtpUrl ? (
        <AuthForm action={requestResetAction} submit={t("auth.forgot.submit")}>
          <Field label={t("auth.email")}><Input name="email" type="email" autoComplete="username" required /></Field>
        </AuthForm>
      ) : (
        <p className="mt-3 text-muted">{t("auth.forgot.noMail")}</p>
      )}
      <Link href="/anmelden" className="mt-4 inline-flex min-h-11 items-center self-start text-small link">{t("auth.forgot.back")}</Link>
    </>
  );
}
