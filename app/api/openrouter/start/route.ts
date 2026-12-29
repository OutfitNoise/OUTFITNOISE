import { cookies } from "next/headers";
import { startOpenRouter } from "@/lib/ai/openrouter";
import { OPENROUTER_COOKIE } from "@/lib/ai/openrouter-result";
import { getSessionUser } from "@/lib/auth/session";
import { env } from "@/lib/env";
import { problem } from "@/lib/server/guard";

/** Leads to the sign-in at OpenRouter. Another site can only make somebody start over, never finish. */
export async function GET(request: Request) {
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const { url, attempt } = startOpenRouter(user.id, new URL(request.url).searchParams.has("start") ? "start" : "settings");
  (await cookies()).set(OPENROUTER_COOKIE, attempt, { path: "/", maxAge: 600, sameSite: "lax", httpOnly: true, secure: env().baseUrl.startsWith("https://") });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
