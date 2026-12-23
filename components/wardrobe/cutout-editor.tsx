"use client";
import { useEffect, useRef, useState } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say, saidOf, Told, type Said } from "@/i18n/said";
import type { CutoutPreview } from "@/lib/server/cutout";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { post } from "./piece-review";

type Cut = { file: Blob; url: string; aspect: number; mediaId: string; ai: boolean };

/** Before and after side by side; nothing is stored before the person agrees, and the photo stays in any case. */
export function CutoutEditor({ item, label, withAi, onDone }: { item: WardrobeItem; label: string; /** A picture model is set up. */ withAi: boolean; onDone: () => void }) {
  const t = useT();
  const [cut, setCut] = useState<Cut | null>(null);
  const [uneven, setUneven] = useState(false);
  const [busy, setBusy] = useState<"plain" | "ai" | "save" | null>("plain");
  const [error, setError] = useState<Said>("");
  const url = useRef<string>(undefined);
  const started = useRef(false);
  async function make(ai: boolean) {
    setBusy(ai ? "ai" : "plain");
    setError("");
    try {
      const { picture, aspect, mediaId } = await post<CutoutPreview>(`/api/items/${item.id}/cutout${ai ? "?ki=1" : ""}`, "", "wardrobe.cutout.offline");
      setUneven(!picture);
      if (picture) {
        const file = new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))], { type: "image/webp" });
        if (url.current) URL.revokeObjectURL(url.current);
        url.current = URL.createObjectURL(file);
        setCut({ file, url: url.current, aspect, mediaId, ai });
      }
    } catch (e) {
      setError(saidOf(e, { key: "wardrobe.cutout.notSaved" }));
    }
    setBusy(null);
  }
  // The way without AI is free, so it is tried right away.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void make(false);
  });
  async function save() {
    if (!cut) return;
    setBusy("save");
    setError("");
    const body = new FormData();
    body.set("photo", cut.file, "photo");
    body.set("mediaId", cut.mediaId);
    if (cut.ai) body.set("ki", "1");
    try {
      const response = await fetch(`/api/items/${item.id}/cutout`, { method: "PUT", body }).catch(() => { throw new Told({ key: "wardrobe.cutout.saveOffline" }); });
      if (!response.ok) throw new Told(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? { key: "wardrobe.cutout.notSaved" });
      onDone();
    } catch (e) {
      setError(saidOf(e, { key: "wardrobe.cutout.notSaved" }));
      setBusy(null);
    }
  }
  const box = "block h-64 rounded-image bg-tile shadow-image p-3";
  return (
    <section aria-label={t("wardrobe.detail.cutout")} className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <figure><span className={box}><GarmentPicture piece={{ ...item, cutout: false, label }} eager /></span><figcaption className="meta mt-2 text-muted">{t("wardrobe.cutout.before")}</figcaption></figure>
        <figure>
          <span className={box}>{cut ? <GarmentPicture piece={{ mediaId: null, src: cut.url, cutout: true, aspect: cut.aspect, crop: null, colorHex: null, label }} eager /> : <span className="grid h-full place-items-center text-center text-small text-on-tile">{t(busy ? "wardrobe.cutout.working" : "wardrobe.cutout.nothing")}</span>}</span>
          <figcaption className="meta mt-2 text-muted">{t(cut?.ai ? "wardrobe.cutout.afterAi" : "wardrobe.cutout.after")}</figcaption>
        </figure>
      </div>
      <div aria-live="polite" className="space-y-2">
        {busy === "ai" && <p className="text-small text-muted">{t("wardrobe.cutout.wait")}</p>}
        {uneven && !busy && <p>{t(withAi ? "wardrobe.cutout.unevenAi" : "wardrobe.cutout.uneven")}</p>}
        {cut && !busy && <p>{t(cut.ai ? "wardrobe.cutout.checkAi" : "wardrobe.cutout.check")}</p>}
        {error && <Message tone="error">{say(t, error)}</Message>}
      </div>
      {cut && <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={busy !== null} onClick={() => void save()}>{t("wardrobe.cutout.take")}</Button>}
      {withAi && (
        <div>
          <Button className="w-full" busy={busy === "ai"} disabled={busy !== null} onClick={() => void make(true)}>{t(cut?.ai ? "wardrobe.cutout.aiAgain" : "wardrobe.cutout.ai")}</Button>
          <p className="mt-2 text-small text-muted">{t("wardrobe.cutout.aiCost")}</p>
        </div>
      )}
    </section>
  );
}
