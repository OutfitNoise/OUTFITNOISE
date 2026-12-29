import { redirect } from "next/navigation";
import { setupAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { AccountFields } from "@/components/account-fields";
import { Field, Input } from "@/components/ui";
import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { setupIsOpen } from "@/lib/auth/register";

export const generateMetadata = titled("setup");
export default async function Setup() {
  if (!(await setupIsOpen())) redirect("/anmelden");
  const t = await getT();
  return (
    <>
      <h1 className="ornament">{t("auth.setup.title")}</h1>
      <p className="mt-3 text-muted">{t("auth.setup.text", { variable: "SETUP_TOKEN", coolify: "SERVICE_PASSWORD_64_SETUP" })}</p>
      <AuthForm action={setupAction} submit={t("auth.createAccount")}>
        <Field label={t("auth.setup.code")}><Input name="code" type="password" autoComplete="off" required /></Field>
        <AccountFields />
      </AuthForm>
    </>
  );
}
