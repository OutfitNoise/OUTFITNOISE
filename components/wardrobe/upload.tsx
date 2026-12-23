"use client";
import { Camera, Check, Images } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button, buttonStyle, Choice, Message, Select } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say, saidOf, Told, type Said } from "@/i18n/said";
import { CATEGORIES, categoryLabel } from "@/lib/domain/labels";
import type { Crop, ItemCategory } from "@/lib/domain/types";

type Row = { key: string; file: File; url: string; category: ItemCategory | null; state: "choose" | "sending" | "done" | "failed"; error?: Said };
const MAX_EDGE = 1600;

/** Upright, at most 1600 px, only the chosen part and without metadata, before anything leaves the device. */
export async function shrinkPhoto(file: Blob, part: Crop = { x: 0, y: 0, width: 1, height: 1 }): Promise<Blob> {
  const picture = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!picture) throw new Told({ key: "wardrobe.photo.unreadable" });
  const [width, height] = [picture.width * part.width, picture.height * part.height];
  const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext("2d")!.drawImage(picture, picture.width * part.x, picture.height * part.y, width, height, 0, 0, canvas.width, canvas.height);
  picture.close();
  const encode = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, 0.85));
  const webp = await encode("image/webp");
  // Safari falls back to PNG, which is needlessly large for a photo. The server stores WebP in any case.
  const blob = webp?.type === "image/webp" ? webp : await encode("image/jpeg");
  if (!blob) throw new Told({ key: "wardrobe.photo.notPrepared" });
  return blob;
}

async function send(row: Row, category: ItemCategory): Promise<void> {
  const body = new FormData();
  body.set("uploadKey", row.key);
  body.set("category", category);
  body.set("photo", await shrinkPhoto(row.file), "photo");
  const response = await fetch("/api/items", { method: "POST", body }).catch(() => null);
  if (!response) throw new Told({ key: "wardrobe.photo.offline" });
  if (!response.ok) throw new Told(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? { key: "wardrobe.photo.notSaved" });
}

export function Upload({ onDone, doneLabel }: { onDone: () => void; doneLabel?: string }) {
  const t = useT();
  const categories = CATEGORIES.map((value) => ({ value, label: categoryLabel(t, value) }));
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>([]);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const patch = (key: string, change: Partial<Row>) => setRows((all) => all.map((r) => (r.key === key ? { ...r, ...change } : r)));
  async function start(row: Row, category: ItemCategory) {
    patch(row.key, { category, state: "sending", error: undefined });
    try {
      await send(row, category);
      patch(row.key, { state: "done" });
      router.refresh();
    } catch (error) {
      patch(row.key, { state: "failed", error: saidOf(error, { key: "wardrobe.photo.notSaved" }) });
    }
  }
  function add(event: ChangeEvent<HTMLInputElement>) {
    const fresh = [...(event.target.files ?? [])].map((file): Row => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { key: crypto.randomUUID(), file, url, category: null, state: "choose" };
    });
    event.target.value = "";
    setRows((all) => [...all, ...fresh]);
  }
  const open = rows.filter((r) => r.state === "choose");
  const failed = rows.filter((r) => r.state === "failed");
  const picker = (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className={buttonStyle({ look: rows.length ? "quiet" : "primary", size: "tall", className: "relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus" })}>
        <Camera aria-hidden className="size-5" />{t("wardrobe.photo.take")}
        <input type="file" accept="image/*" capture="environment" onChange={add} className="sr-only" />
      </label>
      <label className={buttonStyle({ look: "quiet", size: "tall", className: "relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus" })}>
        <Images aria-hidden className="size-5" />{t("wardrobe.photo.choose")}
        <input type="file" accept="image/*" multiple onChange={add} className="sr-only" data-testid="photos" />
      </label>
    </div>
  );
  if (rows.length === 0) return picker;
  return (
    <div className="space-y-5">
      {rows.length === 1 && open.length === 1 ? (
        <div className="space-y-4">
          <img src={open[0].url} alt={t("wardrobe.photo.yours")} className="mx-auto max-h-72" />
          <Choice legend={t("wardrobe.photo.what")} options={categories} value={null} onChange={(c) => void start(open[0], c)} />
        </div>
      ) : (
        <>
          {open.length > 1 && (
            <Select aria-label={t("wardrobe.photo.sortAll")} value="" onChange={(e) => open.forEach((r) => void start(r, e.target.value as ItemCategory))}>
              <option value="" disabled>{t("wardrobe.photo.allAre", { count: open.length })}</option>
              {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </Select>
          )}
          <ul className="space-y-3">
            {rows.map((r, i) => (
              <li key={r.key} className="flex items-center gap-3">
                <img src={r.url} alt="" className="h-16 w-14 shrink-0 object-cover" />
                <div className="min-w-0 flex-1" aria-live="polite">
                  {r.state === "choose" && (
                    <Select aria-label={t("wardrobe.photo.sortOne", { number: i + 1 })} value="" onChange={(e) => void start(r, e.target.value as ItemCategory)}>
                      <option value="" disabled>{t("wardrobe.photo.what")}</option>
                      {categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                    </Select>
                  )}
                  {r.state === "sending" && <p className="text-muted">{t("wardrobe.photo.saving")}</p>}
                  {r.state === "done" && <p className="flex items-center gap-2 text-ok"><Check aria-hidden className="size-5" />{t("wardrobe.photo.saved", { category: categoryLabel(t, r.category!) })}</p>}
                  {r.state === "failed" && <Message tone="error">{say(t, r.error ?? "")}</Message>}
                </div>
                {r.state === "failed" && <Button size="small" onClick={() => void start(r, r.category!)}>{t("wardrobe.photo.again")}</Button>}
              </li>
            ))}
          </ul>
          {failed.length > 1 && <Button className="w-full" onClick={() => failed.forEach((r) => void start(r, r.category!))}>{t("wardrobe.photo.retry", { count: failed.length })}</Button>}
          {rows.some((r) => r.state === "done") && open.length === 0 && !rows.some((r) => r.state === "sending") && <Button look="primary" size="tall" className="w-full" onClick={onDone}>{doneLabel ?? t("common.done")}</Button>}
        </>
      )}
      {open.length !== 1 || rows.length > 1 ? picker : null}
    </div>
  );
}
