import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { RegisterServiceWorker } from "@/components/register-sw";
import "./globals.css";

// Every page carries a fresh CSP nonce and may depend on the session, so nothing is prerendered.
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: { default: "Garderobe", template: "%s · Garderobe" },
  description: "Dein Kleiderschrank und was du heute daraus anziehst.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Garderobe", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
  robots: { index: false, follow: false },
};
export const viewport: Viewport = {
  width: "device-width", initialScale: 1, viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: light)", color: "#f5f3ef" }, { media: "(prefers-color-scheme: dark)", color: "#121417" }],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="de">
      <body>
        {children}
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
