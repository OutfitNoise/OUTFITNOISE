/// <reference lib="webworker" />
import { NetworkOnly, Serwist, type PrecacheEntry } from "serwist";
import { LOCALE_CACHE } from "../i18n/config";
import { MAX_SHARED_PHOTOS, SHARE_PATH, SHARED_PHOTOS, SHARED_SCREEN, SHARED_WORDS, type Shared } from "../lib/domain/share";
import { DEFAULT_APPEARANCE, readAppearance, sameAppearance, THEME_CACHE, THEMES } from "../themes/registry";

declare const self: ServiceWorkerGlobalScope & { __SW_MANIFEST: PrecacheEntry[] };

const lastOf = async (cache: string, name: string) => (await (await caches.open(cache)).match(name))?.text();

/** The page is written in the colours of the original theme. Another one brings its own, from the registry and never from the cache. */
async function dressed(page: Response | undefined): Promise<Response | undefined> {
  const appearance = readAppearance(await lastOf(THEME_CACHE, "/theme"));
  if (!page || !appearance || sameAppearance(appearance, DEFAULT_APPEARANCE)) return page;
  const { light, dark } = THEMES[appearance.theme].previewColors;
  const pair = (i: 0 | 2) => `light-dark(${light[i]},${dark[i]})`;
  const scheme = appearance.mode === "system" ? "light dark" : appearance.mode;
  const css = `:root{color-scheme:${scheme};--page:${pair(0)};--text:${pair(2)};--soft:var(--text);--button:var(--text);--on-button:var(--page);--case:none}`;
  return new Response((await page.text()).replace("</style>", `${css}</style>`), { headers: { "content-type": "text/html; charset=utf-8" } });
}

/** In the language and the look of the last page this browser showed, in English when there is no page for the language. */
async function offlinePage(): Promise<Response | undefined> {
  const locale = await lastOf(LOCALE_CACHE, "/locale");
  return dressed((locale && (await serwist.matchPrecache(`/offline.${locale}.html`))) || (await serwist.matchPrecache("/offline.html")));
}

/**
 * What another app just shared. It stays in memory for the page that opens next, and only once: nothing goes to the server
 * or into a cache before the person saves it. Any website could send something here, so the page only shows it and asks.
 */
let shared: { content: Shared; until: number } | null = null;
async function receive(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => null);
  const photos = form?.getAll(SHARED_PHOTOS).filter((f): f is File => f instanceof File && f.type.startsWith("image/")).slice(0, MAX_SHARED_PHOTOS) ?? [];
  const words = SHARED_WORDS.map((name) => form?.get(name)).filter((word) => typeof word === "string").join("\n").slice(0, 10_000);
  shared = { content: { photos, words }, until: Date.now() + 120_000 };
  return Response.redirect(SHARED_SCREEN, 303);
}
self.addEventListener("fetch", (event) => {
  const { method, url } = event.request;
  if (method === "POST" && url === self.location.origin + SHARE_PATH) event.respondWith(receive(event.request));
});
self.addEventListener("message", (event) => {
  if (event.data !== "shared") return;
  event.ports[0]?.postMessage(shared && shared.until > Date.now() ? shared.content : null);
  shared = null;
});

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
