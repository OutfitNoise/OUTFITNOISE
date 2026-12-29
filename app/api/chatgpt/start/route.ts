import { cookies } from "next/headers";
import { startSignIn } from "@/lib/ai/chatgpt";
import { CHATGPT_COOKIE } from "@/lib/ai/chatgpt-errors";
import { getSessionUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { problem } from "@/lib/server/guard";

/**
 * Leads to the sign-in at OpenAI, in a new tab. A plain link, because a browser opens a tab only as the direct answer to a tap.
 * Another site can only make somebody start over: without the address that the person pastes, nothing is connected.
 */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const { url, attempt } = await startSignIn(user.id, { fresh: new URL(request.url).searchParams.has("other") });
  (await cookies()).set(CHATGPT_COOKIE, attempt, { path: "/", maxAge: 600, sameSite: "lax", httpOnly: true, secure: env().baseUrl.startsWith("https://") });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
