import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { processPhoto } from "@/lib/media/process";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { answerInLines } from "@/lib/server/lines";
import { recreate } from "@/lib/server/recreate";
import { readUpload, uploadProblem } from "@/lib/server/upload";

/** Rebuilds the look of one picture from own pieces and forgets the picture. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  try {
    const photo = (await processPhoto(upload.photo)).find((p) => p.variant === "full")!.data;
    return await answerInLines(recreate(user.id, photo, request.signal), (error) => console.error("recreation failed", { name: (error as Error).name }));
  } catch (error) {
    return error instanceof AiError ? aiProblem(error, error.code === "limit_reached" ? 429 : 502) : uploadProblem(error);
  }
}
