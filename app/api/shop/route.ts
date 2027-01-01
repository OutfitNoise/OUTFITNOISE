import { z } from "zod";
import { getSessionUser } from "@/lib/auth/session";
import { shopUrl } from "@/lib/domain/shop-url";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { lookUpShop, ShopError } from "@/lib/shop/look-up";

const body = z.object({ url: z.string().max(2000).transform(shopUrl), color: z.string().max(80).nullable().default(null), anyPage: z.boolean().default(false) });

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  if (Number(request.headers.get("content-length") ?? Infinity) > 10_000) return problem(413, "errors.linkTooLong");
  const { url, ...options } = body.safeParse(await request.json().catch(() => null)).data ?? {};
  if (!url) return problem(400, "errors.linkInvalid");
  try {
    return Response.json(await lookUpShop(user.id, url, options), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof ShopError) return problem(error.code === "limit" ? 429 : 502, `errors.shop.${error.code}`);
    console.error("shop lookup failed", { name: (error as Error).name });
    return problem(500, "errors.shopUnreadable");
  }
}
