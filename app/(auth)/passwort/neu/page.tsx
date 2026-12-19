import type { Metadata } from "next";
import { resetAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { Field, Input, Message } from "@/components/ui";

export const metadata: Metadata = { title: "Neues Passwort" };
export default async function NewPassword({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <>
      <h1>Neues Passwort</h1>
      {token ? (
        <AuthForm action={resetAction} submit="Passwort speichern">
          <input type="hidden" name="token" value={token} />
          <Field label="Neues Passwort" hint="Mindestens 10 Zeichen."><Input name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required /></Field>
        </AuthForm>
      ) : <Message tone="error" className="mt-6">Dieser Link ist unvollständig oder abgelaufen. Fordere einen neuen an.</Message>}
    </>
  );
}
