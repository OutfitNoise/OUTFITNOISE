import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { DayOutside } from "@/lib/server/day-context";
import { completeLook, completeRequestSchema, composeLooks, looksRequestSchema } from "@/lib/server/ai-looks";
import { composeWeek, weekRequestSchema } from "@/lib/server/ai-week";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { answerInLines } from "@/lib/server/lines";

const report = (error: unknown) => console.error("looks failed", { name: (error as Error).name });

/** A route and not a Server Action: those run one after the other, and nobody should wait for the provider to change a plan. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const parsed = z.union([completeRequestSchema, looksRequestSchema, weekRequestSchema]).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return problem(400, "errors.failed");
  try {
    const { data } = parsed;
    const steps = "itemIds" in data ? completeLook(user.id, data) : "week" in data ? composeWeek(user.id, data.trip) : composeLooks(user.id, data);
    return await answerInLines(steps, report);
  } catch (error) {
    // A page that was open over midnight can ask for a day that is over.
    if (error instanceof DayOutside) return problem(400, "errors.failed");
    if (error instanceof AiError) return aiProblem(error, error.code === "limit_reached" ? 429 : 502);
    report(error);
    return problem(500, "errors.failed");
  }
}
