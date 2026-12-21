"use client";
import { useEffect, useRef, useState } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Message } from "@/components/ui";
import type { CutoutPreview } from "@/lib/server/cutout";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { post } from "./piece-review";

type Cut = { file: Blob; url: string; aspect: number; mediaId: string; ai: boolean };

/** Before and after side by side; nothing is stored before the person agrees, and the photo stays in any case. */
export function CutoutEditor({ item, label, withAi, onDone }: { item: WardrobeItem; label: string; /** A picture model is set up. */ withAi: boolean; onDone: () => void }) {
  const [cut, setCut] = useState<Cut | null>(null);
  const [uneven, setUneven] = useState(false);
  const [busy, setBusy] = useState<"plain" | "ai" | "save" | null>("plain");
  const [error, setError] = useState("");
  const url = useRef<string>(undefined);
  const started = useRef(false);
  async function make(ai: boolean) {
    setBusy(ai ? "ai" : "plain");
    setError("");
    try {
      const { picture, aspect, mediaId } = await post<CutoutPreview>(`/api/items/${item.id}/cutout${ai ? "?ki=1" : ""}`, "", "Keine Verbindung. Dein Foto ist unverändert.");
      setUneven(!picture);
      if (picture) {
        const file = new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))], { type: "image/webp" });
        if (url.current) URL.revokeObjectURL(url.current);
        url.current = URL.createObjectURL(file);
        setCut({ file, url: url.current, aspect, mediaId, ai });
      }
    } catch (e) {
      setError((e as Error).message);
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
      const response = await fetch(`/api/items/${item.id}/cutout`, { method: "PUT", body }).catch(() => { throw new Error("Keine Verbindung. Das Bild wurde nicht gespeichert."); });
      if (!response.ok) throw new Error(((await response.json().catch(() => null)) as { error?: string } | null)?.error ?? "Das Bild wurde nicht gespeichert. Versuch es noch einmal.");
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }
  const box = "block h-64 bg-tile p-3";
  return (
    <section aria-label="Hintergrund entfernen" className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <figure><span className={box}><GarmentPicture piece={{ ...item, cutout: false, label }} eager /></span><figcaption className="meta mt-2 text-muted">Vorher</figcaption></figure>
        <figure>
          <span className={box}>{cut ? <GarmentPicture piece={{ mediaId: null, src: cut.url, cutout: true, aspect: cut.aspect, crop: null, colorHex: null, label }} eager /> : <span className="grid h-full place-items-center text-center text-small text-on-tile">{busy ? "Wird freigestellt …" : "Noch kein Bild"}</span>}</span>
          <figcaption className="meta mt-2 text-muted">{cut?.ai ? "Nachher, von KI bearbeitet" : "Nachher"}</figcaption>
        </figure>
      </div>
      <div aria-live="polite" className="space-y-2">
        {busy === "ai" && <p className="text-small text-muted">Das kann zwei Minuten dauern. Bleib so lange hier.</p>}
        {uneven && !busy && <p>Der Hintergrund ist nicht einfarbig genug. {withAi ? "Dein Bildmodell kann es versuchen." : "Ein Foto vor einer glatten, einfarbigen Wand geht leichter. Oder trag in den Einstellungen ein Modell zum Freistellen ein."}</p>}
        {cut && !busy && <p>{cut.ai ? "Eine KI kann Einzelheiten verändern. Vergleiche Farbe, Aufdruck und Schnitt genau." : "Fehlt etwas vom Teil, dann behalte das Foto."} Dein Foto bleibt erhalten.</p>}
        {error && <Message tone="error">{error}</Message>}
      </div>
      {cut && <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={busy !== null} onClick={() => void save()}>Freigestelltes Bild nehmen</Button>}
      {withAi && (
        <div>
          <Button className="w-full" busy={busy === "ai"} disabled={busy !== null} onClick={() => void make(true)}>{cut?.ai ? "Noch einmal mit KI" : "Mit KI freistellen"}</Button>
          <p className="mt-2 text-small text-muted">Dafür geht dieses Foto an deinen KI-Anbieter. Ein Bild kostet dort deutlich mehr als eine Analyse.</p>
        </div>
      )}
    </section>
  );
}
