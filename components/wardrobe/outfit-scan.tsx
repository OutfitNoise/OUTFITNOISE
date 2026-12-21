"use client";
import { Camera } from "lucide-react";
import type { ChangeEvent } from "react";
import { Button, buttonStyle, Message } from "@/components/ui";
import type { ScannedGarment } from "@/lib/ai/schemas";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { scanDraft } from "./outfit-draft";
import { fileButton, PieceReview, post, toPiece } from "./piece-review";
import { shrinkPhoto } from "./upload";

/** One photo becomes several garments. Everything stays in the draft in memory until the person saves. */
export function OutfitScan({ owner, receiver, items, onDone }: { owner: string; receiver: string; items: WardrobeItem[]; onDone: () => void }) {
  const draft = scanDraft.useDraft(owner);
  const { photo, pieces, busy, error } = draft;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    scanDraft.discard();
    await scanDraft.open(file).then((picture) => scanDraft.change({ owner, photo: picture }), (e: Error) => scanDraft.change({ owner, error: e.message }));
  }
  async function scan() {
    if (!photo) return;
    scanDraft.change({ busy: "scan", error: "" });
    try {
      const body = new FormData();
      body.set("photo", await shrinkPhoto(photo.file), "photo");
      const { garments } = await post<{ garments: ScannedGarment[] }>("/api/outfit-scan", body, "Keine Verbindung. Dein Foto wurde nicht gelesen.");
      if (!scanDraft.isCurrent(photo)) return;
      if (garments.length) scanDraft.change({ busy: null, pieces: garments.map((g, i) => toPiece(g, items, i)) });
      else throw new Error("Auf diesem Foto ist kein Kleidungsstück zu erkennen. Nimm ein Foto, auf dem das ganze Outfit zu sehen ist.");
    } catch (e) {
      if (scanDraft.isCurrent(photo)) scanDraft.change({ busy: null, error: (e as Error).message });
    }
  }
  if (!pieces) {
    return (
      <div className="space-y-5">
        {photo && <img src={photo.url} alt="Dein Outfit-Foto" className="mx-auto max-h-80" />}
        <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: `relative w-full ${fileButton}` })}>
          <Camera aria-hidden className="size-5" />{photo ? "Anderes Foto" : "Foto vom ganzen Outfit"}
          <input type="file" accept="image/*" onChange={pick} disabled={!!busy} className="sr-only" data-testid="outfit-photo" />
        </label>
        {photo && (
          <>
            <p className="text-small text-muted">Das Foto geht an <strong className="font-medium text-ink">{receiver}</strong>. Was dort damit passiert, regelt dieser Anbieter. OUTFITNOISE speichert nur die Ausschnitte der Teile, die du übernimmst.</p>
            <Button look="primary" size="tall" className="w-full" busy={busy === "scan"} disabled={!!busy} onClick={scan}>{busy === "scan" ? "Teile werden gesucht …" : "Senden und Teile finden"}</Button>
          </>
        )}
        <div aria-live="polite">{busy === "scan" && <p className="text-small text-muted">Das dauert je nach Anbieter bis zu zwei Minuten. Du kannst das Fenster schließen, das Ergebnis wartet im Closet.</p>}{error && <Message tone="error">{error}</Message>}</div>
      </div>
    );
  }

  return <PieceReview store={scanDraft} draft={draft} items={items} onDone={onDone} />;
}
