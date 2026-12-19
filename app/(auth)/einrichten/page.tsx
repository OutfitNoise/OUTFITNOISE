import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { setupAction } from "@/app/actions/account";
import { AuthForm } from "@/components/auth-form";
import { AccountFields } from "@/components/account-fields";
import { Field, Input } from "@/components/ui";
import { setupIsOpen } from "@/lib/auth/register";

export const metadata: Metadata = { title: "Einrichten" };
export default async function Setup() {
  if (!(await setupIsOpen())) redirect("/anmelden");
  return (
    <>
      <h1>Das erste Konto anlegen</h1>
      <p className="mt-3 text-muted">Den Einrichtungscode findest du in Coolify unter SERVICE_PASSWORD_64_SETUP. Er gilt genau einmal.</p>
      <AuthForm action={setupAction} submit="Konto anlegen">
        <Field label="Einrichtungscode"><Input name="code" type="password" autoComplete="off" required /></Field>
        <AccountFields />
      </AuthForm>
    </>
  );
}
