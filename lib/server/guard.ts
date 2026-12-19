import "server-only";
import { env } from "@/lib/env";

/**
 * For route handlers that write. Compares with the address the browser really used, as Next.js does for Server Actions:
 * another site can send neither a foreign Host nor a false Origin. BETTER_AUTH_URL counts too, for proxies that rewrite Host.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin || !URL.canParse(origin)) return false;
  return new URL(origin).host === request.headers.get("host") || origin === new URL(env().baseUrl).origin;
}

export const problem = (status: number, message: string) =>
  Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

/** PostgreSQL error code behind a Drizzle error, if there is one. */
export const pgCode = (error: unknown): string | undefined =>
  ((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code) || undefined;
