import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { readVariant } from "@/lib/media/store";

const HEADERS = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" };
const query = z.object({ id: z.uuid(), variant: z.enum(["full", "card", "thumb", "cutout"]) });
/** One answer for "not signed in", "not yours" and "does not exist". */
const notFound = () => new Response(null, { status: 404, headers: HEADERS });

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const parsed = query.safeParse({ id: (await params).id, variant: new URL(request.url).searchParams.get("variant") ?? "card" });
  const user = await getSessionUser();
  if (!parsed.success || !user) return notFound();
  try {
    const picture = await readVariant(user.id, parsed.data.id, parsed.data.variant);
    if (!picture) return notFound();
    return new Response(new Uint8Array(picture.data), {
      headers: { ...HEADERS, "Content-Type": picture.mime, "Content-Length": String(picture.data.length), "Content-Disposition": "inline" },
    });
  } catch (error) {
    console.error("media read failed", { name: (error as Error).name });
    return new Response(null, { status: 500, headers: HEADERS });
  }
}
