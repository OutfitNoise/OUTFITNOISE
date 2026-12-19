import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signInAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { Field, Input, Message } from "@/components/ui";
import { setupIsOpen } from "@/lib/auth/register";
import { getSessionUser } from "@/lib/auth/session";

export const metadata: Metadata = { title: "Anmelden" };
export default async function SignIn({ searchParams }: { searchParams: Promise<{ neu?: string }> }) {
  if (await getSessionUser()) redirect("/");
  if (await setupIsOpen()) redirect("/einrichten");
  return (
    <>
      <h1>Anmelden</h1>
      {(await searchParams).neu && <Message tone="ok" className="mt-3">Dein neues Passwort gilt. Melde dich damit an.</Message>}
      <AuthForm action={signInAction} submit="Anmelden">
        <Field label="E-Mail"><Input name="email" type="email" autoComplete="username" required /></Field>
        <Field label="Passwort"><Input name="password" type="password" autoComplete="current-password" required /></Field>
      </AuthForm>
      <Link href="/passwort" className="mt-4 inline-flex min-h-11 items-center self-start text-small text-accent underline underline-offset-4">Passwort vergessen?</Link>
    </>
  );
}
