import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { previewCutout, saveCutout } from "@/lib/server/cutout";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { readUpload, uploadProblem } from "@/lib/server/upload";

type Context = { params: Promise<{ id: string }> };
const GONE = "Dieses Teil oder sein Foto gibt es nicht mehr.";
const done = (value: unknown) => Response.json(value, { headers: { "Cache-Control": "no-store" } });

async function enter(request: Request, { params }: Context) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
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
    if (error instanceof AiError) return problem(error.code === "limit_reached" ? 429 : 502, error.message);
    console.error("cutout failed", { name: (error as Error).name });
    return problem(500, "Das Freistellen hat nicht geklappt. Dein Foto ist unverändert.");
  }
}

/** Keeps the preview the person agreed to. */
export async function PUT(request: Request, context: Context) {
  const who = await enter(request, context);
  if (who instanceof Response) return who;
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const mediaId = z.uuid().safeParse(upload.form.get("mediaId"));
  if (!mediaId.success) return problem(400, "Die Anfrage ist unvollständig angekommen. Versuch es noch einmal.");
  try {
    return (await saveCutout(who.userId, who.itemId, mediaId.data, upload.photo, upload.form.get("ki") === "1")) ? done({ ok: true }) : problem(409, "Das Foto wurde inzwischen geändert. Stell es noch einmal frei.");
  } catch (error) {
    if (error instanceof AiError) return problem(429, error.message);
    return uploadProblem(error);
  }
}
