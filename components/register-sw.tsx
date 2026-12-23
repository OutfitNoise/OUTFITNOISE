"use client";
import { useEffect } from "react";
import { LOCALE_CACHE, type Locale } from "@/i18n/config";

export function RegisterServiceWorker({ locale }: { locale: Locale }) {
  useEffect(() => {
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  useEffect(() => {
    if ("caches" in window) caches.open(LOCALE_CACHE).then((cache) => cache.put("/locale", new Response(locale))).catch(() => {});
  }, [locale]);
  return null;
}
