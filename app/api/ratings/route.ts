import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isOccasion } from "@/lib/domain/day";
import { isUnclear } from "@/lib/domain/rating";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { createRating } from "@/lib/server/ratings";
import { readUpload, uploadProblem } from "@/lib/server/upload";

const line = (max: number) => z.string().trim().max(max).transform((text) => text.replace(/\s+/g, " ")).nullable();
/** One of our occasions, or the person's own words in `ownOccasion`. */
const fields = z.object({ requestKey: z.uuid(), occasion: z.string().refine(isOccasion).nullable(), ownOccasion: line(120), note: line(300), keepPhoto: z.enum(["true", "false"]) })
  .transform((f, context) => {
    const occasion = f.occasion ?? f.ownOccasion;
    if (!occasion) context.addIssue({ code: "custom", message: "occasion" });
    return { ...f, occasion: occasion ?? "" };
  });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const parsed = fields.safeParse(Object.fromEntries(["requestKey", "occasion", "ownOccasion", "note", "keepPhoto"].map((k) => [k, upload.form.get(k)])));
  if (!parsed.success) return problem(400, "errors.occasionMissing");
  const { requestKey, occasion, note, keepPhoto } = parsed.data;
  try {
    const rating = await createRating(user.id, { requestKey, occasion, note: note || null, keepPhoto: keepPhoto === "true", photo: upload.photo, signal: request.signal });
    return Response.json({ id: rating.id, status: rating.status, unclear: rating.result?.detections?.some(isUnclear) ?? false }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? aiProblem(error) : uploadProblem(error);
  }
}
