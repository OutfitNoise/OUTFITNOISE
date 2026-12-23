import "server-only";
import { getT } from "@/i18n/server";
import type { MessageKey } from "@/i18n/types";
import type { AiError } from "@/lib/ai/errors";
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

type ProblemKey = Extract<MessageKey, `errors.${string}` | `aiErrors.${string}`>;
/** `error` is for the person and follows their language; `code` is stable and meant for programs. */
export async function problem(status: number, key: ProblemKey, values?: Record<string, string | number>): Promise<Response> {
  const t = (await getT()) as unknown as (key: string, values?: Record<string, string | number>) => string;
  return Response.json({ error: t(key, values), code: key.replace(/^(errors|aiErrors)\./, "") }, { status, headers: { "Cache-Control": "no-store" } });
}
export const aiProblem = (error: AiError, status = 502) => problem(status, `aiErrors.${error.code}`);

/** PostgreSQL error code behind a Drizzle error, if there is one. */
export const pgCode = (error: unknown): string | undefined =>
  ((error as { cause?: { code?: string } }).cause?.code ?? (error as { code?: string }).code) || undefined;
