import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { aiProblem, isSameOrigin, problem } from "@/lib/server/guard";
import { compareProducts, itemPhoto, sentPhoto } from "@/lib/server/product-search";
import { readForm, uploadProblem } from "@/lib/server/upload";

const fields = z.object({ searchId: z.uuid(), itemId: z.uuid().nullable() });

/** The photo comes along for a garment that is not stored yet; otherwise the stored one is used. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  const upload = await readForm(request);
  if (upload instanceof Response) return upload;
  const input = fields.safeParse({ searchId: upload.form.get("searchId"), itemId: upload.form.get("itemId") }).data;
  if (!input) return problem(400, "errors.incomplete");
  try {
    const { photo } = upload;
    const candidates = await compareProducts(user.id, input.searchId, async () => (photo ? sentPhoto(photo) : input.itemId ? itemPhoto(user.id, input.itemId) : null));
    return candidates ? Response.json({ candidates }, { headers: { "Cache-Control": "no-store" } }) : problem(404, "errors.searchGone");
  } catch (error) {
    return error instanceof AiError ? aiProblem(error, error.code === "limit_reached" ? 429 : 502) : uploadProblem(error);
  }
}
