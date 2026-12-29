import { NextResponse, type NextRequest } from "next/server";
import { LOCALE_HINT_HEADER, matchLocale } from "@/i18n/config";

/** One fresh nonce per page. Sessions are checked where the data is read, not here. */
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const dev = process.env.NODE_ENV === "development";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Positions and fabric colours are inline styles.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  // An invitation link says in which language it was written. Never taken from the visitor's own header.
  headers.delete(LOCALE_HINT_HEADER);
  const hint = matchLocale(request.nextUrl.searchParams.get("lang"));
  if (hint) headers.set(LOCALE_HINT_HEADER, hint);
  headers.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = { matcher: ["/((?!api/|_next/static|_next/image|icons/|install/|fonts/|preview/|sw.js|offline\\.|manifest.webmanifest|favicon.ico).*)"] };
