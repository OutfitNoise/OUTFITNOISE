"use client";
import { useSyncExternalStore } from "react";

/** Chrome, Edge and other browsers built on Chromium offer the installation with this event. It is not in the types of the DOM. */
type InstallPrompt = Event & { prompt: () => Promise<{ outcome: "accepted" | "dismissed" }> };
let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const set = (next: InstallPrompt | null) => { offer = next; listeners.forEach((listener) => listener()); };

/** The browser makes the offer once, on any page, so the whole app listens and the settings use it later. */
export function watchInstallOffer() {
  const keep = (event: Event) => set(event as InstallPrompt);
  const done = () => set(null);
  window.addEventListener("beforeinstallprompt", keep);
  window.addEventListener("appinstalled", done);
  return () => { window.removeEventListener("beforeinstallprompt", keep); window.removeEventListener("appinstalled", done); };
}
/** An offer works only once. */
export async function install() {
  const current = offer;
  set(null);
  await current?.prompt();
}

export type InstallState = "installed" | "offered" | "insecure" | "apple" | "other";
function read(): InstallState {
  if (window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && navigator.standalone === true)) return "installed";
  if (offer) return "offered";
  if (!window.isSecureContext) return "insecure";
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)) return "apple";
  return "other";
}
const subscribe = (done: () => void) => { listeners.add(done); return () => { listeners.delete(done); }; };
export const useInstallState = () => useSyncExternalStore(subscribe, read, (): InstallState => "other");
