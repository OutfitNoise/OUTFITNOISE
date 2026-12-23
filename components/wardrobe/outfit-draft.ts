"use client";
import { useSyncExternalStore } from "react";
import { Told, type Said } from "@/i18n/said";
import type { ScannedGarment } from "@/lib/ai/schemas";
import type { Crop } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ItemValues } from "./item-fields";
import type { SearchState } from "./product-search";
import type { ShopFacts } from "./shop-product";

export type Picture = { file: Blob; url: string; aspect: number };
export type Source = "photo" | "shop" | "own";
export type Piece = {
  key: string; found: ScannedGarment; matches: WardrobeItem[];
  verdict: "new" | "owned" | "skip" | "never" | null;
  /** Wardrobe check only: place in the rating, and which own garment it is. */
  index: number; ownedId: string | null; /** What the comparison of pictures said; `match` null: none of the lookalikes. */ hint?: { match: WardrobeItem | null };
  /** What the person changed about the garment. Everything else comes from the photo and the shop. */ edits: Partial<ItemValues>; link: string; crop: Crop;
  source: Source; shopPictures: Picture[]; /** The chosen one of them. */ shopPicture: Picture | null; ownPicture: Picture | null; shop: ShopFacts | null;
  /** Online search for this garment. It goes on while the sheet is closed. */ search: SearchState | null;
  asking: boolean; note: { tone: "error" | "ok" | "warn"; text: Said } | null;
  saving: "no" | "busy" | "done" | "failed"; error?: Said;
};
export type Draft = { owner: string | null; photo: Picture | null; pieces: Piece[] | null; busy: "scan" | "save" | null; error: Said; ratingId?: string; /** Lookalikes are being compared in the background. */ comparing?: boolean };
const EMPTY: Draft = { owner: null, photo: null, pieces: null, busy: null, error: "" };

/** Garments that still wait for a decision or for being saved. */
export const openPieces = ({ pieces }: Draft) => pieces?.filter((p) => p.verdict === null || (p.verdict === "new" && p.saving !== "done")).length ?? 0;
export const isPending = (d: Draft) => d.busy !== null || openPieces(d) > 0;
export async function openPicture(file: Blob): Promise<Picture> {
  const size = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!size) throw new Told({ key: "wardrobe.photo.unreadable" });
  const aspect = size.width / size.height;
  size.close();
  return { file, url: URL.createObjectURL(file), aspect };
}
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

/**
 * An outfit photo under review. It outlives the sheet and page changes inside the app, because finding the garments cost
 * the person an AI request. It lives in memory only: the whole photo is never written to the device.
 * `guarded`: a reload would lose the result, so the browser asks first.
 */
function createDraft(guarded: boolean) {
  let draft = EMPTY;
  const urls: string[] = [];
  const listeners = new Set<() => void>();
  function commit(next: Draft) {
    draft = next;
    if (guarded && isPending(draft)) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
    listeners.forEach((listener) => listener());
  }
  const change = (part: Partial<Draft>) => commit({ ...draft, ...part });
  const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
  return {
    change,
    patch: (key: string, part: Partial<Piece> | ((piece: Piece) => Partial<Piece>)) =>
      change({ pieces: draft.pieces?.map((p) => (p.key === key ? { ...p, ...(typeof part === "function" ? part(p) : part) } : p)) ?? null }),
    piece: (key: string) => draft.pieces?.find((p) => p.key === key),
    discard() {
      urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
      commit(EMPTY);
    },
    /** True while `photo` is still the one under review; answers for an older one are dropped. */
    isCurrent: (photo: Picture) => draft.photo === photo,
    hasRating: (id: string) => draft.ratingId === id,
    async open(file: Blob): Promise<Picture> {
      const picture = await openPicture(file);
      urls.push(picture.url);
      return picture;
    },
    /** Another account on the same open page sees nothing of it. */
    useDraft(owner: string): Draft {
      const current = useSyncExternalStore(subscribe, () => draft, () => EMPTY);
      return current.owner === owner ? current : EMPTY;
    },
  };
}
export type DraftStore = ReturnType<typeof createDraft>;
export const scanDraft = createDraft(true);
/** The photo behind the latest rating. The rating itself is stored, so nothing is lost by leaving. */
export const checkDraft = createDraft(false);
export function discardDrafts() {
  scanDraft.discard();
  checkDraft.discard();
}
