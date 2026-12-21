import { z } from "zod";
import { AiError } from "@/lib/ai/errors";
import { getSessionUser } from "@/lib/auth/session";
import { MAX_QUERY } from "@/lib/domain/product-search";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { searchProducts } from "@/lib/server/product-search";

const body = z.object({ query: z.string().trim().min(2).max(MAX_QUERY), itemId: z.uuid().nullable().default(null) });

/** The search goes on when the person leaves: it is paid for, and asking the same again returns the stored result. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "Anfrage abgelehnt.");
  const user = await getSessionUser();
  if (!user) return problem(401, "Melde dich neu an.");
  if (Number(request.headers.get("content-length") ?? Infinity) > 5_000) return problem(413, "Diese Suche ist zu lang.");
  const input = body.safeParse(await request.json().catch(() => null)).data;
  if (!input) return problem(400, "Schreib ein paar Worte zum Teil, zum Beispiel Marke und Art.");
  try {
    const result = await searchProducts(user.id, input);
    return result ? Response.json(result, { headers: { "Cache-Control": "no-store" } }) : problem(404, "Dieses Teil gibt es nicht mehr.");
  } catch (error) {
    if (error instanceof AiError) return problem(error.code === "limit_reached" ? 429 : 502, error.message);
    console.error("product search failed", { name: (error as Error).name });
    return problem(500, "Die Suche hat nicht geklappt. Versuch es noch einmal.");
  }
}
