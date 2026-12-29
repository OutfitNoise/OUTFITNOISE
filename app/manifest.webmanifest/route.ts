import { DEFAULT_LOCALE, matchLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";
import { SHARE_PATH, SHARED_PHOTOS, SHARED_WORDS } from "@/lib/domain/share";

const icon = (name: string, size: number, purpose?: "maskable") => ({ src: `/icons/${name}-${size}.png`, sizes: `${size}x${size}`, type: "image/png", ...(purpose && { purpose }) });

/** A long press on the icon of the app shows these. */
const shortcut = (name: string, url: string, picture: string) => ({ name, url, icons: [{ src: `/icons/shortcut-${picture}.png`, sizes: "96x96", type: "image/png" }] });
/** Pictures of the dialog before the installation. It takes only PNG and JPEG. */
const picture = (locale: string, name: string, sizes: string, form_factor: "narrow" | "wide") => ({ src: `/install/${locale}/${name}.jpg`, sizes, type: "image/jpeg", form_factor });

/** The browser asks for this file without cookies, so the page names its language in the address. The id keeps it one app. */
export function GET(request: Request) {
  const locale = matchLocale(new URL(request.url).searchParams.get("lang")) ?? DEFAULT_LOCALE;
  const t = translatorFor(locale);
  return Response.json({
    name: "OUTFITNOISE", short_name: "OUTFITNOISE", description: t("metadata.description"), lang: locale,
    id: "/", start_url: "/", scope: "/", display: "standalone", background_color: "#0b0b0b", theme_color: "#0b0b0b",
    icons: [icon("icon", 192), icon("icon", 512), icon("maskable", 192, "maskable"), icon("maskable", 512, "maskable")],
    shortcuts: [shortcut(t("wardrobe.add"), "/schrank?neu=1", "add"), shortcut(t("navigation.closet"), "/schrank", "closet"), shortcut(t("navigation.addSheet.rate"), "/outfits/kritik", "rate")],
    screenshots: [picture(locale, "today", "780x1688", "narrow"), picture(locale, "closet", "780x1688", "narrow"), picture(locale, "noise-ai", "780x1688", "narrow"), picture(locale, "today-wide", "1440x1000", "wide")],
    // Puts the installed app into the share menu of Android and of Chrome and Edge on a computer.
    share_target: { action: SHARE_PATH, method: "POST", enctype: "multipart/form-data", params: { ...Object.fromEntries(SHARED_WORDS.map((name) => [name, name])), files: [{ name: SHARED_PHOTOS, accept: ["image/*"] }] } },
  }, { headers: { "content-type": "application/manifest+json", "cache-control": "public, max-age=3600" } });
}
