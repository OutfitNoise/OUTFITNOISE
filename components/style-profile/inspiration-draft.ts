"use client";
import { useSyncExternalStore } from "react";
import { MAX_PICTURES, type Kind } from "@/lib/domain/inspiration";
import type { InspirationView } from "@/lib/server/inspiration";

export type Shot = { key: string; file: Blob; url: string };
export type InspirationDraft = { owner: string | null; shots: Shot[]; kind: Kind | null; busy: boolean; error: string; found: InspirationView | null; /** Keys of what the person wants to keep. */ chosen: string[] };
const EMPTY: InspirationDraft = { owner: null, shots: [], kind: null, busy: false, error: "", found: null, chosen: [] };

/** Outlives page changes inside the app, because the answer cost an AI request. In memory only. */
let draft = EMPTY;
let running: AbortController | null = null;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export function changeInspiration(part: Partial<InspirationDraft>) {
  draft = { ...draft, ...part };
  listeners.forEach((listener) => listener());
}
export function useInspiration(owner: string): InspirationDraft {
  const current = useSyncExternalStore(subscribe, () => draft, () => EMPTY);
  return current.owner === owner ? current : { ...EMPTY, owner };
}
export function discardInspiration() {
  running?.abort();
  draft.shots.forEach((s) => URL.revokeObjectURL(s.url));
  changeInspiration(EMPTY);
}
export const stopInspiration = () => running?.abort();

/** Columns and width of one cell; cells are 3 : 4 like a photo of a person. */
const GRID: Record<number, [columns: number, width: number]> = { 1: [1, 1020], 2: [2, 765], 3: [2, 576], 4: [2, 576], 5: [3, 510], 6: [3, 510] };
/** All pictures on one sheet: one request instead of six, and the originals with their metadata never leave the device. */
async function contactSheet(shots: Shot[]): Promise<Blob> {
  const [columns, width] = GRID[shots.length];
  const height = (width / 3) * 4;
  const gap = 12;
  const canvas = document.createElement("canvas");
  canvas.width = columns * (width + gap) + gap;
  canvas.height = Math.ceil(shots.length / columns) * (height + gap) + gap;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#555555";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  for (const [i, { file }] of shots.entries()) {
    const picture = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
    if (!picture) throw new Error(`Bild ${i + 1} kann dein Browser nicht lesen. Entferne es oder nimm ein JPEG, PNG oder WebP.`);
    const scale = Math.min(width / picture.width, height / picture.height);
    const [w, h] = [picture.width * scale, picture.height * scale];
    pen.drawImage(picture, gap + (i % columns) * (width + gap) + (width - w) / 2, gap + Math.floor(i / columns) * (height + gap) + (height - h) / 2, w, h);
    picture.close();
  }
  const sheet = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!sheet) throw new Error("Die Bilder ließen sich nicht vorbereiten.");
  return sheet;
}

export const findingKey = (f: { feature: string; value: string }) => `${f.feature}:${f.value}`;
export function addShots(owner: string, files: File[]) {
  const mine = draft.owner === owner ? draft : { ...EMPTY, owner };
  const room = MAX_PICTURES - mine.shots.length;
  changeInspiration({
    ...mine, found: null, error: files.length > room ? `Es gehen höchstens ${MAX_PICTURES} Bilder auf einmal. Die übrigen fehlen hier.` : "",
    shots: [...mine.shots, ...files.slice(0, room).map((file) => ({ key: crypto.randomUUID(), file, url: URL.createObjectURL(file) }))],
  });
}
export async function readShots(): Promise<void> {
  const { shots, kind } = draft;
  if (draft.busy || !shots.length || !kind) return;
  changeInspiration({ busy: true, error: "" });
  const { signal } = (running = new AbortController());
  try {
    const body = new FormData();
    body.set("kind", kind);
    body.set("count", String(shots.length));
    body.set("photo", await contactSheet(shots), "photo");
    const response = await fetch("/api/inspiration", { method: "POST", body, signal }).catch(() => {
      throw new Error(signal.aborted ? "Abgebrochen. Was dein Anbieter schon gerechnet hat, kann er trotzdem zählen." : "Keine Verbindung. Deine Bilder stehen noch hier.");
    });
    const found = (await response.json().catch(() => ({}))) as InspirationView & { error?: string };
    if (!response.ok || !found.findings) throw new Error(found.error ?? "Das hat nicht geklappt. Versuch es noch einmal.");
    // Whatever the profile rejects so far waits for an explicit yes.
    if (draft.shots === shots) changeInspiration({ busy: false, found, chosen: [...found.findings.filter((f) => !f.against).map(findingKey), ...found.notes] });
  } catch (error) {
    if (draft.shots === shots) changeInspiration({ busy: false, error: (error as Error).message });
  }
}
