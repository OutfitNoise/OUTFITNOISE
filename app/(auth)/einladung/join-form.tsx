"use client";
import { useSyncExternalStore } from "react";
import { joinAction } from "@/app/actions/account";
import { AccountFields } from "@/components/account-fields";
import { AuthForm } from "@/components/auth-form";
import { Message } from "@/components/ui";

const subscribe = (done: () => void) => {
  window.addEventListener("hashchange", done);
  return () => window.removeEventListener("hashchange", done);
};

/** The token stays behind # so that it never appears in a server log. */
export function JoinForm() {
  const token = useSyncExternalStore(subscribe, () => window.location.hash.slice(1), () => null);
  if (token === "") return <Message tone="error" className="mt-6">In diesem Link fehlt der Einladungscode. Öffne den Link noch einmal vollständig.</Message>;
  return (
    <AuthForm action={joinAction} submit="Konto anlegen">
      <input type="hidden" name="token" value={token ?? ""} />
      <AccountFields />
    </AuthForm>
  );
}
