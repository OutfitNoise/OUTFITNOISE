"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { decideAction } from "@/app/actions/rating";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Message, Sheet } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say } from "@/i18n/said";
import { checkDraft } from "@/components/wardrobe/outfit-draft";
import { PieceReview, toPiece } from "@/components/wardrobe/piece-review";
import type { Detection } from "@/lib/domain/rating";
import type { PieceView } from "@/lib/server/day-view";
import type { WardrobeItem } from "@/lib/server/wardrobe";

/** Which garments of the photo are already in the closet. `items` only while the photo is at hand: adding needs it. */
export function WardrobeCheck({ owner, ratingId, detections, pieces, items, canSearch }: {
  canSearch: boolean; owner: string; ratingId: string; detections: Detection[]; pieces: Record<string, PieceView>; items: WardrobeItem[] | null;
}) {
  const t = useT();
  const router = useRouter();
  const draft = checkDraft.useDraft(owner);
  const [open, setOpen] = useState(false);
  const [busy, start] = useTransition();
  const [problem, setProblem] = useState(false);
  const rows = detections.map((d, index) => ({ ...d, index, piece: d.itemId ? pieces[d.itemId] : undefined }));
  const known = rows.filter((r) => r.piece);
  // A garment that was deleted since is open again.
  const unsettled = rows.filter((r) => !r.piece && r.status !== "ignored" && r.decision !== "skip" && r.decision !== "never");
  const fresh = unsettled.filter((r) => r.status === "new_item").length;
  const maybe = unsettled.length - fresh;
  const comparing = draft.busy === "scan";

  function review() {
    const kept = (draft.pieces ?? []).filter((p) => !(p.saving === "done" && unsettled.some((u) => u.index === p.index)));
    const added = unsettled.filter((u) => !kept.some((p) => p.index === u.index)).map((u) => {
      const piece = toPiece(u.found, items!, u.index, u.candidateIds);
      if (u.seen === "same" && piece.matches[0]?.id === u.candidateIds[0]) return { ...piece, verdict: "owned" as const, ownedId: u.candidateIds[0], hint: { match: piece.matches[0] } };
      return u.seen === "none" ? { ...piece, hint: { match: null } } : u.status === "new_item" ? piece : { ...piece, verdict: null };
    });
    checkDraft.change({ pieces: [...kept, ...added].sort((x, y) => x.index - y.index) });
    setOpen(true);
  }
  const reject = (index: number) => start(async () => {
    const ok = await decideAction({ ratingId, index, decision: "reopen", itemId: null }).catch(() => false);
    setProblem(!ok);
    router.refresh();
  });
  return (
    <section aria-label={t("products.check.title")} className="border-t border-line pt-5">
      <h3>{t("products.check.title")}</h3>
      <p className="meta mt-1 text-muted">
        {[t("products.check.recognized", { count: detections.length }), t("products.check.known", { count: known.length }), maybe > 0 && t("products.check.unclear", { count: maybe }), fresh > 0 && t("products.check.fresh", { count: fresh })].filter(Boolean).join(" · ")}
      </p>
      {known.length > 0 && (
        <ul className="mt-3 divide-y divide-line">
          {known.map((r) => (
            <li key={r.index} className="flex items-center gap-4 py-2">
              <span className="size-16 shrink-0 rounded-image bg-tile shadow-image p-1"><GarmentPicture piece={r.piece!} /></span>
              <span className="min-w-0 flex-1 hyphens-auto break-words">{r.piece!.label}</span>
              {items && r.decision !== "new" && <Button size="small" look="plain" disabled={busy || comparing} aria-label={t("products.check.wrongFor", { name: r.piece!.label })} onClick={() => reject(r.index)}>{t("products.check.wrong")}</Button>}
            </li>
          ))}
        </ul>
      )}
      {unsettled.length > 0 && (items
        ? <Button className="mt-3 w-full" busy={comparing} disabled={comparing} onClick={review}>{comparing ? t("products.check.comparing") : t("products.check.review", { count: unsettled.length })}</Button>
        : <p className="mt-2 text-small text-muted">{t("products.check.leftOpen", { count: unsettled.length })}</p>)}
      <div aria-live="polite">{problem && <Message tone="error" className="mt-3">{t("common.failedAgain")}</Message>}{items && draft.error && <p className="mt-2 text-small text-muted">{say(t, draft.error)}</p>}</div>
      {items && (
        <Sheet open={open} onOpenChange={setOpen} title={t("products.check.title")} description={t("products.check.text")}>
          {draft.pieces && <PieceReview store={checkDraft} draft={draft} items={items} canSearch={canSearch} onDone={() => setOpen(false)} />}
        </Sheet>
      )}
    </section>
  );
}
