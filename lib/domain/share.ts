import { shopUrl } from "./shop-url";

/** The address in the manifest that a phone sends shared photos and links to. The service worker answers it, see sw/sw.ts. */
export const SHARE_PATH = "/teilen";
/** The screen that asks what to do with them. */
export const SHARED_SCREEN = "/schrank?neu=geteilt";
/** The fields of the form in which the phone sends them. */
export const SHARED_PHOTOS = "photos";
export const SHARED_WORDS = ["url", "text", "title"] as const;
export const MAX_SHARED_PHOTOS = 20;
/** `words` is everything that came as text: Android puts the address of a page into any of title, text and url. */
export type Shared = { photos: File[]; words: string };

/** The first link in shared words, for example "Look at this: https://shop.example/shirt". */
export function sharedLink(words: string): string | null {
  for (const [found] of words.matchAll(/https?:\/\/[^\s<>"]+/gi)) {
    const link = shopUrl(found.replace(/[.,;:!?)\]}'’“”»]+$/, ""));
    if (link) return link;
  }
  return null;
}
