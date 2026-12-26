import { z } from "zod";
import { getLocale } from "@/i18n/server";
import { getSessionUser } from "@/lib/auth/session";
import { throttle } from "@/lib/auth/throttle";
import { isSameOrigin, problem } from "@/lib/server/guard";
import { searchPlaces } from "@/lib/server/places";

const body = z.object({ query: z.string().trim().min(2).max(100) });

/** Place search while typing. A POST, so that nobody finds an address in an access log. */
export async function POST(request: Request) {
  if (!isSameOrigin(request)) return problem(403, "errors.refused");
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  if (Number(request.headers.get("content-length") ?? Infinity) > 2_000) return problem(413, "errors.incomplete");
  const { data } = body.safeParse(await request.json().catch(() => null));
  if (!data) return problem(400, "errors.incomplete");
  if (!(await throttle(`places:${user.id}`, 60, 60))) return problem(429, "errors.tooManyAttempts");
  try {
    return Response.json({ places: await searchPlaces(data.query, await getLocale()) }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // The text of the search is not logged.
    console.warn("place search failed", (error as Error).name);
    return problem(502, "errors.placesOffline");
  }
}
