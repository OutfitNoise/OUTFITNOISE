/// <reference lib="webworker" />
import { NetworkOnly, Serwist, type PrecacheEntry } from "serwist";
import { LOCALE_CACHE } from "../i18n/config";

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST: PrecacheEntry[] };

/** In the language of the last page this browser showed, in English when there is no page for it. */
async function offlinePage(): Promise<Response | undefined> {
  const locale = await (await (await caches.open(LOCALE_CACHE)).match("/locale"))?.text();
  return (locale && (await serwist.matchPrecache(`/offline.${locale}.html`))) || serwist.matchPrecache("/offline.html");
}

/**
 * Holds only public files: scripts, styles, icons and the offline page. Pages, photos, sessions and answers always come
 * from the network, so a second person on this device can never see leftovers of the first.
 */
const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  skipWaiting: true,
  clientsClaim: true,
  runtimeCaching: [{ matcher: ({ request }) => request.mode === "navigate", handler: new NetworkOnly({ plugins: [{ handlerDidError: offlinePage }] }) }],
});
serwist.addEventListeners();
