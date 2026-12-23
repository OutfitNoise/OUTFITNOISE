import type { Metadata, Viewport } from "next";
import { Anton, Barlow_Condensed, Exo_2, Inter, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/components/register-sw";
import { LOCALES } from "@/i18n/config";
import { getLocale, getT } from "@/i18n/server";
import "./globals.css";

// Downloaded at build time and served from this host, so no visitor ever contacts Google.
const anton = Anton({ weight: "400", subsets: ["latin"], variable: "--font-anton" });
const barlow = Barlow_Condensed({ weight: ["600", "700"], subsets: ["latin"], variable: "--font-barlow" });
const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const jetbrains = JetBrains_Mono({ subsets: ["latin"], variable: "--font-jetbrains" });
// Only for the name in the logo.
const exo = Exo_2({ weight: "900", style: "italic", subsets: ["latin"], variable: "--font-exo-2" });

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
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", interactiveWidget: "resizes-content", themeColor: "#0b0b0b", colorScheme: "dark" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} dir={LOCALES[locale].dir} className={`${anton.variable} ${barlow.variable} ${inter.variable} ${jetbrains.variable} ${exo.variable}`}>
      <body>
        {children}
        <RegisterServiceWorker locale={locale} />
      </body>
    </html>
  );
}
