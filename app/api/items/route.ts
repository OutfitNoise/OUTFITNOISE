import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { ITEM_CATEGORIES } from "@/lib/domain/types";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { createItemFromPhoto, foundItemSchema } from "@/lib/server/items";
import { readUpload, uploadProblem } from "@/lib/server/upload";

const fields = z.object({ uploadKey: z.uuid(), category: z.enum(ITEM_CATEGORIES) });
const json = (value: string) => { try { return JSON.parse(value); } catch { return undefined; } };

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const upload = await readUpload(request);
  if (upload instanceof Response) return upload;
  const parsed = fields.safeParse({ uploadKey: upload.form.get("uploadKey"), category: upload.form.get("category") });
  if (!parsed.success) return problem(400, "Wähle eine Kategorie.");
  const details = upload.form.get("found");
  const found = typeof details === "string" ? foundItemSchema.safeParse(json(details)) : undefined;
  if (found && !found.success) return problem(400, "Eine Angabe passt nicht. Prüfe den Shop-Link und die Textlänge.");
  try {
    return Response.json(await createItemFromPhoto(user.id, { ...parsed.data, photo: upload.photo, found: found?.data }), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return uploadProblem(error);
  }
}
