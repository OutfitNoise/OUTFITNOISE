import { cookies } from "next/headers";
import { AiError } from "@/lib/ai/errors";
import { consumeAiLimit } from "@/lib/ai/limits";
import { backTo, finishOpenRouter } from "@/lib/ai/openrouter";
import { OPENROUTER_COOKIE, type OpenRouterResult } from "@/lib/ai/openrouter-result";
import { getSessionUser } from "@/lib/auth/session";
import { env } from "@/lib/env";

/**
 * OpenRouter sends the browser back to this address. It changes something although it is a GET, so it counts only together with
 * the sealed attempt of the same person and its state, which no other site knows.
 */
export async function GET(request: Request) {
  const go = (to: string) => new Response(null, { status: 303, headers: { Location: to, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
  const user = await getSessionUser();
  if (!user) return go(`${env().baseUrl}/anmelden`);
  const { searchParams } = new URL(request.url);
  const jar = await cookies();
  const stored = jar.get(OPENROUTER_COOKIE)?.value;
  let result: OpenRouterResult = "failed";
  try {
    await consumeAiLimit(user.id, "settings");
    ({ result } = await finishOpenRouter(user.id, { code: (searchParams.get("code") ?? "").slice(0, 2_000), state: searchParams.get("state"), stored }));
  } catch (error) {
    if (!(error instanceof AiError)) throw error;
  }
  jar.delete(OPENROUTER_COOKIE);
  return go(backTo(user.id, stored, result));
}
