import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { DayOutside } from "@/lib/server/day-context";
import { completeLook, completeRequestSchema, composeLooks, looksRequestSchema } from "@/lib/server/ai-looks";
import { composeWeek, weekRequestSchema } from "@/lib/server/ai-week";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";

/** No proxy on the way may collect the lines or pack them, or everything arrives at once again. */
const HEADERS = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" };
const report = (error: unknown) => console.error("looks failed", { name: (error as Error).name });

/** One JSON object per line. Whoever leaves ends the lines, not the work behind them. */
function lines(first: IteratorResult<unknown>, steps: AsyncGenerator<unknown>): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  let next: IteratorResult<unknown> | null = first;
  return new ReadableStream({
    async pull(controller) {
      try {
        const { value, done } = next ?? await steps.next();
        next = null;
        if (done) controller.close(); else controller.enqueue(encoder.encode(`${JSON.stringify(value)}\n`));
      } catch (error) {
        // The looks that have arrived stay on the screen. The missing last line tells the page that this was not all.
        report(error);
        controller.close();
      }
    },
    cancel: async () => void (await steps.return(undefined)),
  });
}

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
    // The status can only tell what went wrong as long as nothing has been sent.
    return new Response(lines(await steps.next(), steps), { headers: HEADERS });
  } catch (error) {
    // A page that was open over midnight can ask for a day that is over.
    if (error instanceof DayOutside) return problem(400, "errors.failed");
    if (error instanceof AiError) return aiProblem(error, error.code === "limit_reached" ? 429 : 502);
    report(error);
    return problem(500, "errors.failed");
  }
}
