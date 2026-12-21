import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { compareProducts, itemPhoto, sentPhoto } from "@/lib/server/product-search";
import { readForm, uploadProblem } from "@/lib/server/upload";

const fields = z.object({ searchId: z.uuid(), itemId: z.uuid().nullable() });

/** The photo comes along for a garment that is not stored yet; otherwise the stored one is used. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const upload = await readForm(request);
  if (upload instanceof Response) return upload;
  const input = fields.safeParse({ searchId: upload.form.get("searchId"), itemId: upload.form.get("itemId") }).data;
  if (!input) return problem(400, "Die Anfrage ist unvollständig angekommen. Versuch es noch einmal.");
  try {
    const photo = upload.photo ? await sentPhoto(upload.photo) : input.itemId ? await itemPhoto(user.id, input.itemId) : null;
    if (!photo) return problem(404, "Zu diesem Teil gibt es kein Foto.");
    const candidates = await compareProducts(user.id, input.searchId, photo);
    return candidates ? Response.json({ candidates }, { headers: { "Cache-Control": "no-store" } }) : problem(404, "Diese Suche gibt es nicht mehr.");
  } catch (error) {
    return error instanceof AiError ? problem(502, error.message) : uploadProblem(error);
  }
}
