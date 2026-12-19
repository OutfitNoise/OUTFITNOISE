import "server-only";
import { env } from "@/lib/env";

/** For route handlers that write. Server Actions get the same check from Next.js itself. */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return origin !== null && origin === new URL(env().baseUrl).origin;
}

export const problem = (status: number, message: string) =>
  Response.json({ error: message }, { status, headers: { "Cache-Control": "no-store" } });

/** PostgreSQL error code behind a Drizzle error, if there is one. */
export const pgCode = (error: unknown): string | undefined =>
  ((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code) || undefined;
