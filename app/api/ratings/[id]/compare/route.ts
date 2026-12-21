import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { readUpload, uploadProblem } from "@/lib/server/upload";
import { compareOpen } from "@/lib/server/wardrobe-check";

/** The photo comes a second time because the app does not keep it. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return problem(404, "Diese Beurteilung gibt es nicht.");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  try {
    return Response.json({ compared: await compareOpen(user.id, id.data, upload.photo, request.signal) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? problem(502, error.message) : uploadProblem(error);
  }
}
