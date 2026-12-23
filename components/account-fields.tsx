"use client";
import { Field, Input } from "@/components/ui";
import { useT } from "@/i18n/client";
import { NAME, PASSWORD } from "@/lib/domain/account";

export function AccountFields() {
  const t = useT();
  return (
    <>
      <Field label={t("auth.name")}><Input name="name" autoComplete="name" maxLength={NAME.max} required /></Field>
      <Field label={t("auth.email")}><Input name="email" type="email" autoComplete="username" required /></Field>
      <Field label={t("auth.password")} hint={t("auth.passwordHint", { min: PASSWORD.min })}><Input name="password" type="password" autoComplete="new-password" minLength={PASSWORD.min} maxLength={PASSWORD.max} required /></Field>
    </>
  );
}
