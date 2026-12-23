import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { previewCutout, saveCutout } from "@/lib/server/cutout";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { readUpload, uploadProblem } from "@/lib/server/upload";

type Context = { params: Promise<{ id: string }> };
const GONE = "errors.itemOrPhotoGone";
const done = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "no-store" } });

async function enter(request: Request, { params }: Context) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const id = z.uuid().safeParse((await params).id);
  return id.success ? { userId: user.id, itemId: id.data } : problem(404, GONE);
}

/** A preview. `?ki=1` sends the photo to the person's AI provider, everything else stays on this server. */
export async function POST(request: Request, context: Context) {
  const who = await enter(request, context);
  if (who instanceof Response) return who;
  try {
    const preview = await previewCutout(who.userId, who.itemId, new URL(request.url).searchParams.get("ki") === "1");
    return preview ? done(preview) : problem(404, GONE);
  } catch (error) {
    if (error instanceof AiError) return aiProblem(error, error.code === "limit_reached" ? 429 : 502);
    console.error("cutout failed", { name: (error as Error).name });
    return problem(500, "errors.cutoutFailed");
  }
}

/** Keeps the preview the person agreed to. */
export async function PUT(request: Request, context: Context) {
  const who = await enter(request, context);
  if (who instanceof Response) return who;
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const mediaId = z.uuid().safeParse(upload.form.get("mediaId"));
  if (!mediaId.success) return problem(400, "errors.incomplete");
  try {
    return (await saveCutout(who.userId, who.itemId, mediaId.data, upload.photo, upload.form.get("ki") === "1")) ? done({ ok: true }) : problem(409, "errors.photoChanged");
  } catch (error) {
    if (error instanceof AiError) return aiProblem(error, 429);
    return uploadProblem(error);
  }
}
