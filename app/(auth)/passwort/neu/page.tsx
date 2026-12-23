import { resetAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { Field, Input, Message } from "@/components/ui";
import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { PASSWORD } from "@/lib/domain/account";

export const generateMetadata = titled("newPassword");
export default async function NewPassword({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const t = await getT();
  return (
    <>
      <h1 className="ornament">{t("auth.newPassword")}</h1>
      {token ? (
        <AuthForm action={resetAction} submit={t("auth.reset.submit")}>
          <input type="hidden" name="token" value={token} />
          <Field label={t("auth.newPassword")} hint={t("auth.passwordHint", { min: PASSWORD.min })}><Input name="password" type="password" autoComplete="new-password" minLength={PASSWORD.min} maxLength={PASSWORD.max} required /></Field>
        </AuthForm>
      ) : <Message tone="error" className="mt-6">{t("auth.reset.linkBroken")}</Message>}
    </>
  );
}
