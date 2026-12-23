import { DEFAULT_LOCALE, matchLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";

const icon = (name: string, size: number, purpose?: "maskable") => ({ src: `/icons/${name}-${size}.png`, sizes: `${size}x${size}`, type: "image/png", ...(purpose && { purpose }) });

/** The browser asks for this file without cookies, so the page names its language in the address. The id keeps it one app. */
export function GET(request: Request) {
  const locale = matchLocale(new URL(request.url).searchParams.get("lang")) ?? DEFAULT_LOCALE;
  return Response.json({
    name: "OUTFITNOISE", short_name: "OUTFITNOISE", description: translatorFor(locale)("metadata.description"), lang: locale,
    id: "/", start_url: "/", scope: "/", display: "standalone", background_color: "#0b0b0b", theme_color: "#0b0b0b",
    icons: [icon("icon", 192), icon("icon", 512), icon("maskable", 192, "maskable"), icon("maskable", 512, "maskable")],
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
}
