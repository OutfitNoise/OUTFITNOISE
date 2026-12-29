import type { Shared } from "@/lib/domain/share";

/** Asks the service worker for what another app just shared. It answers only once, and null when nothing is there. */
export function claimShared(): Promise<Shared | null> {
  const worker = "serviceWorker" in navigator ? navigator.serviceWorker.controller : null;
  if (!worker) return Promise.resolve(null);
  return new Promise((done) => {
    const { port1, port2 } = new MessageChannel();
    const late = setTimeout(() => done(null), 5_000);
    port1.onmessage = (event) => { clearTimeout(late); port1.close(); done(event.data as Shared | null); };
    worker.postMessage("shared", [port2]);
  });
}

let waiting: File | null = null;
/** Carries a shared photo over to the page that rates outfits. In memory only, and it is taken once. */
export const photoForRating = {
  hand: (photo: File) => { waiting = photo; },
  take: () => { const photo = waiting; waiting = null; return photo; },
};
