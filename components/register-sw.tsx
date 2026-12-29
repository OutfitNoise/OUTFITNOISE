"use client";
import { useEffect } from "react";
import { LOCALE_CACHE, type Locale } from "@/i18n/config";
import { watchInstallOffer } from "./install-prompt";

export function RegisterServiceWorker({ locale }: { locale: Locale }) {
  useEffect(watchInstallOffer, []);
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  useEffect(() => {
    if ("caches" in window) caches.open(LOCALE_CACHE).then((cache) => cache.put("/locale", new Response(locale))).catch(() => {});
  }, [locale]);
  return null;
}
