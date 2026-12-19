import type { Metadata } from "next";
import Link from "next/link";
import { requestResetAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { Field, Input } from "@/components/ui";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Passwort vergessen" };
export default function ForgotPassword() {
  return (
    <>
      <h1>Passwort vergessen</h1>
      {env().smtpUrl ? (
        <AuthForm action={requestResetAction} submit="Link anfordern">
          <Field label="E-Mail"><Input name="email" type="email" autoComplete="username" required /></Field>
        </AuthForm>
      ) : (
        <p className="mt-3 text-muted">Diese Installation verschickt keine E-Mails. Wer sie betreibt, kann dein Passwort auf dem Server zurücksetzen.</p>
      )}
      <Link href="/anmelden" className="mt-4 inline-flex min-h-11 items-center self-start text-small text-accent underline underline-offset-4">Zurück zur Anmeldung</Link>
    </>
  );
}
