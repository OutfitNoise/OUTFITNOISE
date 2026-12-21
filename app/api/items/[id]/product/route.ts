import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { connectProduct, shopFactsSchema } from "@/lib/server/items";
import { readForm, uploadProblem } from "@/lib/server/upload";

const facts = z.string().max(10_000).transform((value, ctx) => { try { return JSON.parse(value) as unknown; } catch { ctx.addIssue("invalid JSON"); return z.NEVER; } }).pipe(shopFactsSchema);

/** Connects an own garment with a product of a shop, optionally with a new picture. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) return problem(404, "Dieses Teil gibt es nicht mehr.");
  const upload = await readForm(request);
  if (upload instanceof Response) return upload;
  const parsed = facts.safeParse(upload.form.get("facts"));
  if (!parsed.success) return problem(400, "Eine Angabe passt nicht. Prüfe den Shop-Link und die Textlänge.");
  try {
    if (!(await connectProduct(user.id, id.data, parsed.data, upload.photo))) return problem(404, "Dieses Teil gibt es nicht mehr.");
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return uploadProblem(error);
  }
}
