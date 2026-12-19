/// <reference lib="webworker" />
import { NetworkOnly, Serwist, type PrecacheEntry } from "serwist";

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST: PrecacheEntry[] };

/**
 * Holds only public files: scripts, styles, icons and the offline page. Pages, photos, sessions and answers always come
 * from the network, so a second person on this device can never see leftovers of the first.
 */
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [{ matcher: ({ request }) => request.mode === "navigate", handler: new NetworkOnly() }],
  fallbacks: { entries: [{ url: "/offline.html", matcher: ({ request }) => request.mode === "navigate" }] },
});
serwist.addEventListeners();
