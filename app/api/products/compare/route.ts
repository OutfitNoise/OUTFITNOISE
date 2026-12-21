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
    const { photo } = upload;
    const candidates = await compareProducts(user.id, input.searchId, async () => (photo ? sentPhoto(photo) : input.itemId ? itemPhoto(user.id, input.itemId) : null));
    return candidates ? Response.json({ candidates }, { headers: { "Cache-Control": "no-store" } }) : problem(404, "Diese Suche oder das Foto dazu gibt es nicht mehr.");
  } catch (error) {
    return error instanceof AiError ? problem(error.code === "limit_reached" ? 429 : 502, error.message) : uploadProblem(error);
  }
}
