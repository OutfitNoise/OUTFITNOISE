import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { processPhoto } from "@/lib/media/process";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { readUpload, uploadProblem } from "@/lib/server/upload";
import { comparePictures, questionsSchema } from "@/lib/server/wardrobe-check";

/** The second look at garments that resemble own ones. The photo comes again because the app does not keep it. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const questions = questionsSchema.safeParse(upload.form.get("questions"));
  if (!questions.success) return problem(400, "errors.incomplete");
  try {
    const photo = (await processPhoto(upload.photo)).find((p) => p.variant === "full")!.data;
    return Response.json({ answers: await comparePictures(user.id, photo, questions.data, request.signal) ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? aiProblem(error) : uploadProblem(error);
  }
}
