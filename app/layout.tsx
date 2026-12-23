import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/components/register-sw";
import { LOCALES } from "@/i18n/config";
import { getLocale, getT } from "@/i18n/server";
import { fontsToPreload } from "@/themes/fonts";
import { THEMES } from "@/themes/registry";
import { getAppearance } from "@/themes/server";
import { ThemeProvider } from "@/themes/theme-provider";
import "./globals.css";

// Every page carries a fresh CSP nonce and may depend on the session, so nothing is prerendered.
export const dynamic = "force-dynamic";
export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: { default: "OUTFITNOISE", template: "%s · OUTFITNOISE" },
    description: t("metadata.description"),
    manifest: `/manifest.webmanifest?lang=${t.locale}`,
    appleWebApp: { capable: true, title: "OUTFITNOISE", statusBarStyle: "black-translucent" },
    icons: { icon: [{ url: "/icons/icon-32.png", sizes: "32x32" }, { url: "/icons/icon-192.png", sizes: "192x192" }], apple: "/icons/apple-touch-icon.png" },
    robots: { index: false, follow: false },
  };
}
export async function generateViewport(): Promise<Viewport> {
  const { theme, mode } = await getAppearance();
  const { light: [light], dark: [dark] } = THEMES[theme].previewColors;
  return {
    width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content",
    themeColor: mode === "system" ? [{ media: "(prefers-color-scheme: light)", color: light }, { media: "(prefers-color-scheme: dark)", color: dark }] : mode === "light" ? light : dark,
    colorScheme: mode === "system" ? "light dark" : mode,
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const [locale, appearance] = await Promise.all([getLocale(), getAppearance()]);
  return (
    <html lang={locale} dir={LOCALES[locale].dir} data-theme={appearance.theme} data-mode={appearance.mode}>
      <head>
        {/* Only the fonts of this theme. The browser fetches others when a page shows them. As elements, because hints of preload() come after the first HTML. */}
        {fontsToPreload(appearance.theme).map((font) => <link key={font} rel="preload" href={font} as="font" type="font/woff2" crossOrigin="anonymous" />)}
      </head>
      <body>
        <ThemeProvider saved={appearance}>{children}</ThemeProvider>
        <RegisterServiceWorker locale={locale} />
      </body>
    </html>
  );
}
