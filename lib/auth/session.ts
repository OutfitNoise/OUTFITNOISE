import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/auth";

export class NotSignedInError extends Error {
  constructor() {
    super("not signed in");
    this.name = "NotSignedInError";
  }
}

export type SessionUser = { id: string; name: string; email: string; role: "operator" | "member"; sessionId: string };

/** Verified against the database once per request; no cookie cache, so a revoked session ends at once. */
export const getSessionUser = cache(async (): Promise<SessionUser | null> => {
  const result = await auth().api.getSession({ headers: await headers() });
  if (!result) return null;
  const { user, session } = result;
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role === "operator" ? "operator" : "member",
    sessionId: session.id,
  };
});

export async function requireUserId(): Promise<string> {
  const user = await getSessionUser();
  if (!user) throw new NotSignedInError();
  return user.id;
}

/** For pages: sends visitors without a session to the sign-in page. */
export async function requirePageUser(): Promise<SessionUser> {
  return (await getSessionUser()) ?? redirect("/anmelden");
}
