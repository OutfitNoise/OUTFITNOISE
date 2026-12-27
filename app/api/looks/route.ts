import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { completeLook, completeRequestSchema, composeLooks, looksRequestSchema } from "@/lib/server/ai-looks";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";

/** A route and not a Server Action: those run one after the other, and nobody should wait for the provider to change a plan. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const parsed = z.union([completeRequestSchema, looksRequestSchema]).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "errors.failed");
  try {
    const { data } = parsed;
    return Response.json(await ("itemIds" in data ? completeLook(user.id, data) : composeLooks(user.id, data)), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AiError) return aiProblem(error, error.code === "limit_reached" ? 429 : 502);
    console.error("looks failed", { name: (error as Error).name });
    return problem(500, "errors.failed");
  }
}
