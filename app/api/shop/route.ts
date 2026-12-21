import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { shopUrl } from "@/lib/domain/shop-url";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { lookUpShop, ShopError } from "@/lib/shop/look-up";

const body = z.object({ url: z.string().max(2000).transform(shopUrl), color: z.string().max(80).nullable().default(null) });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  if (Number(request.headers.get("content-length") ?? Infinity) > 10_000) return problem(413, "Dieser Link ist zu lang.");
  const { url, color } = body.safeParse(await request.json().catch(() => null)).data ?? {};
  if (!url) return problem(400, "Das ist kein Link zu einer Shop-Seite. Kopiere ihn aus der Adresszeile.");
  try {
    return Response.json(await lookUpShop(user.id, url, color), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ShopError) return problem(error.code === "limit" ? 429 : 502, error.message);
    console.error("shop lookup failed", { name: (error as Error).name });
    return problem(500, "Die Shop-Seite ließ sich nicht lesen. Versuch es noch einmal.");
  }
}
