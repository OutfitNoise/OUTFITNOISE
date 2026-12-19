"use client";
import { useSyncExternalStore } from "react";
import type { ScannedGarment } from "@/lib/ai/schemas";
import type { Crop, ItemCategory } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";

export type Picture = { file: Blob; url: string; aspect: number };
export type Source = "photo" | "shop" | "own";
export type Piece = {
  key: string; found: ScannedGarment; matches: WardrobeItem[];
  verdict: "new" | "owned" | "skip" | null;
  category: ItemCategory | null; layer: "base" | "mid"; subcategory: string; brand: string; link: string; crop: Crop;
  source: Source; shopPicture: Picture | null; ownPicture: Picture | null; shop: Omit<ShopFinding, "picture"> | null;
  asking: boolean; note: { tone: "error" | "ok"; text: string } | null;
  saving: "no" | "busy" | "done" | "failed"; error?: string;
};
type Draft = { owner: string | null; photo: Picture | null; pieces: Piece[] | null; busy: "scan" | "save" | null; error: string };

/**
 * The outfit photo under review. It outlives the sheet and page changes inside the app, because finding the garments cost
 * the person an AI request. It lives in memory only: the whole photo is never written to the device.
 */
const EMPTY: Draft = { owner: null, photo: null, pieces: null, busy: null, error: "" };
let draft = EMPTY;
const urls: string[] = [];
const listeners = new Set<() => void>();

/** Garments that still wait for a decision or for being saved. */
export const openPieces = ({ pieces }: Draft) => pieces?.filter((p) => p.verdict === null || (p.verdict === "new" && p.saving !== "done")).length ?? 0;
export const isPending = (d: Draft) => d.busy !== null || openPieces(d) > 0;
const warn = (event: BeforeUnloadEvent) => event.preventDefault();

function commit(next: Draft) {
  draft = next;
  // A reload would lose the result, so the browser asks first.
  if (isPending(draft)) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
  listeners.forEach((listener) => listener());
}
export const changeDraft = (change: Partial<Draft>) => commit({ ...draft, ...change });
export const patchPiece = (key: string, change: Partial<Piece> | ((piece: Piece) => Partial<Piece>)) =>
  changeDraft({ pieces: draft.pieces?.map((p) => (p.key === key ? { ...p, ...(typeof change === "function" ? change(p) : change) } : p)) ?? null });
export function discardDraft() {
  urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  commit(EMPTY);
}
/** True while `photo` is still the one under review; answers for an older one are dropped. */
export const isCurrent = (photo: Picture) => draft.photo === photo;
export function pictureUrl(file: Blob): string {
  const url = URL.createObjectURL(file);
  urls.push(url);
  return url;
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
/** Another account on the same open page sees nothing of it. */
export function useOutfitDraft(owner: string): Draft {
  const current = useSyncExternalStore(subscribe, () => draft, () => EMPTY);
  return current.owner === owner ? current : EMPTY;
}
