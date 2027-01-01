"use client";
import { useSyncExternalStore } from "react";
import { askForLooks } from "@/components/ask-for-looks";
import { openPicture, type Picture } from "@/components/wardrobe/outfit-draft";
import { openShopPictures } from "@/components/wardrobe/shop-product";
import { shrinkPhoto } from "@/components/wardrobe/upload";
import { saidOf, Told, type Said } from "@/i18n/said";
import type { RecreatedView, Recreation } from "@/lib/server/recreate";
import type { ShopFinding } from "@/lib/shop/look-up";

type State = { owner: string | null; photo: Picture | null; /** All that came from one link. */ pictures: Picture[]; busy: "open" | "send" | null; looks: RecreatedView[]; /** The look on the screen. */ picked: number; error: Said };
const EMPTY: State = { owner: null, photo: null, pictures: [], busy: null, looks: [], picked: 0, error: "" };

let state = EMPTY;
/** The latest task. Whatever an older one still finds is dropped. */
let running = new AbortController();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
function change(part: Partial<State>) {
  state = { ...state, ...part };
  listeners.forEach((listener) => listener());
}

/** Puts new pictures in place of the earlier look. */
async function start(owner: string, load: (signal: AbortSignal) => Promise<Picture[]>) {
  running.abort();
  const mine = running = new AbortController();
  state.pictures.forEach(({ url }) => URL.revokeObjectURL(url));
  change({ ...EMPTY, owner, busy: "open" });
  try {
    const pictures = await load(mine.signal);
    if (running === mine) change({ pictures, photo: pictures[0], busy: null });
  } catch (e) {
    if (running === mine) change({ busy: null, error: saidOf(e, { key: "wardrobe.photo.unreadable" }) });
  }
}

/** The pictures a page names for its preview. A page that gives none is no error of the person, so the sentence says what helps. */
async function picturesOf(url: string, signal: AbortSignal): Promise<Picture[]> {
  const response = await fetch("/api/shop", { method: "POST", body: JSON.stringify({ url, anyPage: true }), signal }).catch(() => { throw new Told({ key: "common.offline.server" }); });
  const answer = (await response.json().catch(() => null)) as (Partial<ShopFinding> & { error?: string }) | null;
  if (response.status === 429 || response.status === 401) throw new Told(answer?.error ?? { key: "common.failedAgain" });
  if (!response.ok || !answer?.pictures?.length) throw new Told({ key: "outfits.recreate.noPicture" });
  return openShopPictures(answer.pictures, openPicture);
}

/**
 * The look of a picture on its way to an own one. It outlives page changes inside the app, because the answer cost the person an
 * AI request. It lives in memory only and is gone after a reload.
 */
export const recreation = {
  choose: (owner: string, photo: Blob) => start(owner, async () => [await openPicture(photo)]),
  fromLink: (owner: string, url: string) => start(owner, (signal) => picturesOf(url, signal)),
  take: (photo: Picture) => change({ photo, looks: [], picked: 0, error: "" }),
  pick: (picked: number) => change({ picked }),
  async send() {
    if (!state.photo) return;
    const mine = running = new AbortController();
    change({ busy: "send", looks: [], picked: 0, error: "" });
    const body = new FormData();
    const ready = await shrinkPhoto(state.photo.file).then((photo) => body.set("photo", photo, "photo")).then(() => null, (e: unknown) => saidOf(e, { key: "wardrobe.photo.notPrepared" }));
    const answer = ready ? null : await askForLooks<RecreatedView, Recreation>(body, (look) => { if (running === mine) change({ looks: [...state.looks, look] }); }, mine.signal);
    if (running !== mine) return;
    const looks = answer?.done?.looks ?? state.looks;
    const why = (): Said => {
      if (ready) return ready;
      if (mine.signal.aborted) return looks.length ? "" : { key: "outfits.critique.aborted" };
      if (answer?.done) return looks.length ? "" : { key: answer.done.seen ? "outfits.recreate.nothingFits" : "outfits.recreate.nothingSeen" };
      return looks.length ? { key: "outfits.recreate.interrupted" } : answer?.error ?? { key: "common.offline.server" };
    };
    change({ busy: null, looks, error: why() });
  },
  cancel: () => running.abort(),
};
/** Another account on the same open page sees nothing of it. */
export function useRecreation(owner: string): State {
  const current = useSyncExternalStore(subscribe, () => state, () => EMPTY);
  return current.owner === owner ? current : EMPTY;
}
