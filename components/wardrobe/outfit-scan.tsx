"use client";
import { Camera } from "lucide-react";
import type { ChangeEvent } from "react";
import { Button, buttonStyle, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say, saidOf, Told } from "@/i18n/said";
import type { ScannedGarment } from "@/lib/ai/schemas";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { scanDraft, type Picture, type Piece } from "./outfit-draft";
import { fileButton, PieceReview, post, toPiece } from "./piece-review";
import { shrinkPhoto } from "./upload";

/** Puts a photo under review. An earlier one goes. */
export async function reviewPhoto(owner: string, file: Blob) {
  scanDraft.discard();
  await scanDraft.open(file).then((picture) => scanDraft.change({ owner, photo: picture }), (e: unknown) => scanDraft.change({ owner, error: saidOf(e, { key: "wardrobe.photo.unreadable" }) }));
}

/** One photo becomes several garments. Everything stays in the draft in memory until the person saves. */
export function OutfitScan({ owner, receiver, items, canSearch, onDone }: { canSearch: boolean; owner: string; receiver: string; items: WardrobeItem[]; onDone: () => void }) {
  const t = useT();
  const draft = scanDraft.useDraft(owner);
  const { photo, pieces, busy, error } = draft;

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await reviewPhoto(owner, file);
  }
  /** One more request, only when something resembles an own garment. The person can already decide; a failure costs nothing but the hint. */
  async function compare(of: Picture, shot: Blob, found: Piece[]) {
    const questions = found.flatMap((p) => (p.matches.length && p.found.crop ? [{ index: p.index, crop: p.found.crop, candidateIds: p.matches.map((g) => g.id) }] : []));
    if (!questions.length) return;
    scanDraft.change({ comparing: true });
    const body = new FormData();
    body.set("photo", shot, "photo");
    body.set("questions", JSON.stringify(questions));
    const { answers } = await post<{ answers: { index: number; itemId: string | null }[] }>("/api/outfit-scan/compare", body, "common.failedAgain").catch(() => ({ answers: [] }));
    if (!scanDraft.isCurrent(of)) return;
    for (const { index, itemId } of answers) {
      const piece = found[index];
      const match = piece.matches.find((g) => g.id === itemId) ?? null;
      if (itemId === null || match) scanDraft.patch(piece.key, { hint: { match }, matches: match ? [match, ...piece.matches.filter((g) => g !== match)] : piece.matches });
    }
    scanDraft.change({ comparing: false });
  }
  async function scan() {
    if (!photo) return;
    scanDraft.change({ busy: "scan", error: "" });
    try {
      const body = new FormData();
      const shot = await shrinkPhoto(photo.file);
      body.set("photo", shot, "photo");
      const { garments } = await post<{ garments: ScannedGarment[] }>("/api/outfit-scan", body, "products.scan.offline");
      if (!scanDraft.isCurrent(photo)) return;
      const found = garments.map((g, i) => toPiece(g, items, i));
      if (found.length) {
        scanDraft.change({ busy: null, pieces: found });
        void compare(photo, shot, found);
      } else throw new Told({ key: "products.scan.nothing" });
    } catch (e) {
      if (scanDraft.isCurrent(photo)) scanDraft.change({ busy: null, error: saidOf(e, { key: "common.failedAgain" }) });
    }
  }
  if (!pieces) {
    return (
      <div className="space-y-5">
        {photo && <img src={photo.url} alt={t("products.scan.photo")} className="mx-auto max-h-80" />}
        <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: `relative w-full ${fileButton}` })}>
          <Camera aria-hidden className="size-5" />{t(photo ? "products.scan.other" : "products.scan.choose")}
          <input type="file" accept="image/*" onChange={pick} disabled={!!busy} className="sr-only" data-testid="outfit-photo" />
        </label>
        {photo && (
          <>
            <p className="text-small text-muted">{t.rich("products.scan.privacy", { receiver, strong: (text) => <strong className="font-medium text-ink">{text}</strong> })}</p>
            <Button look="primary" size="tall" className="w-full" busy={busy === "scan"} disabled={!!busy} onClick={scan}>{t(busy === "scan" ? "products.scan.searching" : "products.scan.send")}</Button>
          </>
        )}
        <div aria-live="polite">{busy === "scan" && <p className="text-small text-muted">{t("products.scan.takes")}</p>}{error && <Message tone="error">{say(t, error)}</Message>}</div>
      </div>
    );
  }

  return <PieceReview store={scanDraft} draft={draft} items={items} canSearch={canSearch} onDone={onDone} />;
}
