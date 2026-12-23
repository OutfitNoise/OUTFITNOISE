import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { readUpload, uploadProblem } from "@/lib/server/upload";
import { compareOpen } from "@/lib/server/wardrobe-check";

/** The photo comes a second time because the app does not keep it. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return problem(404, "errors.ratingGone");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  try {
    return Response.json({ compared: await compareOpen(user.id, id.data, upload.photo, request.signal) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? aiProblem(error) : uploadProblem(error);
  }
}
