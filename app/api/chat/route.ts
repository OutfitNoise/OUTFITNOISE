import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { ChatProblem, converse, questionSchema } from "@/lib/server/chat";
import { isSameOrigin, problem } from "@/lib/server/guard";

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  if (Number(request.headers.get("content-length") ?? Infinity) > 10_000) return problem(413, "Diese Nachricht ist zu lang.");
  const question = questionSchema.safeParse(await request.json().catch(() => null));
  if (!question.success) return problem(400, "Schreib eine Nachricht mit höchstens 1000 Zeichen.");
  try {
    return Response.json(await converse(user.id, question.data, request.signal), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof AiError) return problem(502, error.message);
    if (error instanceof ChatProblem) return problem(409, error.message);
    console.error("chat failed", { name: (error as Error).name });
    return problem(500, "Das hat nicht geklappt. Versuch es noch einmal.");
  }
}
