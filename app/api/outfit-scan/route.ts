import { AiError } from "@/lib/ai/errors";
import { scanOutfit } from "@/lib/ai/tasks";
import { getSessionUser } from "@/lib/auth/session";
import { processPhoto } from "@/lib/media/process";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { readUpload, uploadProblem } from "@/lib/server/upload";

/** Reads one outfit photo and forgets it. What becomes of the result is decided by the person and saved via /api/items. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  try {
    const photo = (await processPhoto(upload.photo)).find((p) => p.variant === "full")!.data;
    return Response.json({ garments: await scanOutfit(user.id, photo) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return error instanceof AiError ? problem(502, error.message) : uploadProblem(error);
  }
}
