import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { KINDS, MAX_PICTURES } from "@/lib/domain/inspiration";
import { processPhoto } from "@/lib/media/process";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { findPreferences } from "@/lib/server/inspiration";
import { readUpload, uploadProblem } from "@/lib/server/upload";

const fields = z.object({ kind: z.enum(KINDS.map((k) => k.value)), count: z.coerce.number().int().min(1).max(MAX_PICTURES) });

/** Gets all pictures as one sheet that the browser has put together, reads it once and forgets it. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const parsed = fields.safeParse({ kind: upload.form.get("kind"), count: upload.form.get("count") });
  if (!parsed.success) return problem(400, "Sag dazu, was die Bilder zeigen.");
  try {
    const sheet = (await processPhoto(upload.photo)).find((p) => p.variant === "full")!.data;
    return Response.json(await findPreferences(user.id, { sheet, ...parsed.data, signal: request.signal }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? problem(502, error.message) : uploadProblem(error);
  }
}
