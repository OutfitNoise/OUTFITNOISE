import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { replacePhoto } from "@/lib/server/items";
import { readUpload, uploadProblem } from "@/lib/server/upload";

/** Gives an own garment another picture. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return problem(404, "errors.itemGone");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  try {
    if (!(await replacePhoto(user.id, id.data, upload.photo))) return problem(404, "errors.itemGone");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return uploadProblem(error);
  }
}
