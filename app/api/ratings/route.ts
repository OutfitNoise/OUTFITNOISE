import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isOccasion } from "@/lib/domain/day";
import { isUnclear } from "@/lib/domain/rating";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { createRating } from "@/lib/server/ratings";
import { readUpload, uploadProblem } from "@/lib/server/upload";

const fields = z.object({ requestKey: z.uuid(), occasion: z.string().refine(isOccasion), keepPhoto: z.enum(["true", "false"]) });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const parsed = fields.safeParse(Object.fromEntries(["requestKey", "occasion", "keepPhoto"].map((k) => [k, upload.form.get(k)])));
  if (!parsed.success) return problem(400, "Wähle einen Anlass.");
  const { requestKey, occasion, keepPhoto } = parsed.data;
  try {
    const rating = await createRating(user.id, { requestKey, occasion: occasion as never, keepPhoto: keepPhoto === "true", photo: upload.photo, signal: request.signal });
    return Response.json({ id: rating.id, status: rating.status, unclear: rating.result?.detections?.some(isUnclear) ?? false }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? problem(502, error.message) : uploadProblem(error);
  }
}
