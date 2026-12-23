import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { ChatProblem, converse, questionSchema } from "@/lib/server/chat";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  if (Number(request.headers.get("content-length") ?? Infinity) > 10_000) return problem(413, "errors.messageTooLong");
  const question = questionSchema.safeParse(await request.json().catch(() => null));
  if (!question.success) return problem(400, "errors.messageInvalid", { max: 1000 });
  try {
    return Response.json(await converse(user.id, question.data, request.signal), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AiError) return aiProblem(error);
    if (error instanceof ChatProblem) return Response.json({ error: error.text, code: error.code }, { status: 409, headers: { "Cache-Control": "no-store" } });
    console.error("chat failed", { name: (error as Error).name });
    return problem(500, "errors.failed");
  }
}
