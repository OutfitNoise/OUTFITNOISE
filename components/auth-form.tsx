"use client";
import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/app/actions/account";
import { Button, Message } from "@/components/ui";

export function AuthForm({ action, submit, children }: {
  action: (state: FormState, form: FormData) => Promise<FormState>; submit: string; children: ReactNode;
}) {
  const [state, run, busy] = useActionState(action, null);
  return (
    <form action={run} className="mt-6 space-y-4">
      {children}
      <div className="min-h-5" aria-live="polite">{state && <Message tone={state.tone}>{state.text}</Message>}</div>
      <Button type="submit" look="primary" size="tall" busy={busy} disabled={busy} className="w-full">{submit}</Button>
    </form>
  );
}
