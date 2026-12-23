"use client";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import Link from "next/link";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, IconButton } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { LookView, OptionView, PieceView } from "@/lib/server/day-view";

export type SwapIntent = { preferred?: OptionView; notToday: boolean; acceptMore: boolean; target: PieceView[] };

/** Opens below the collage and stays non-modal, so the current look remains visible and usable for comparison. */
export function SwapTray({ look, piece, pinned, today, onClose, onSwap, restoreFocus }: {
  look: LookView; piece: PieceView | null; pinned: boolean; today: string; onClose: () => void; onSwap: (intent: SwapIntent) => void; restoreFocus: () => void;
}) {
  const t = useT();
  const swap = piece && look.swaps[piece.id];
  const replaceWith = (option: PieceView) => look.pieces.map((p) => (p.id === piece!.id ? { ...option, slot: p.slot } : p));
  const name = (id: string, from: PieceView[]) => from.find((p) => p.id === id);
  return (
    <Dialog.Root open={piece !== null} modal={false} onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onInteractOutside={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => { e.preventDefault(); restoreFocus(); }}
          className="fixed inset-x-0 bottom-0 z-40 mx-auto max-h-[52dvh] max-w-xl overflow-y-auto rounded-t-sheet border-t border-line-strong bg-raised px-4 shadow-dialog pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 data-[state=open]:animate-rise lg:bottom-6 lg:right-6 lg:left-auto lg:w-md lg:rounded-dialog lg:border"
        >
          {piece && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 pt-2">
                  <Dialog.Title className="text-sub">{piece.label}</Dialog.Title>
                  {piece.detail && <p className="text-small text-muted short:sr-only">{piece.detail}</p>}
                </div>
                <div className="-mr-2 flex shrink-0">
                  <Link href={`/schrank?teil=${piece.id}`} className="inline-flex min-h-11 items-center px-2 text-small link">{t("today.look.view")}</Link>
                  <Dialog.Close asChild><IconButton label={t("common.close")}><X aria-hidden className="size-5" /></IconButton></Dialog.Close>
                </div>
              </div>

              {!swap && <p role="status" className="py-6 text-muted">{t("today.swap.searching")}</p>}

              {swap?.kind === "replace" && (
                <>
                  <Button look="quiet" size="tall" className="mt-2 w-full" onClick={() => onSwap({ notToday: true, acceptMore: false, target: swap.options[0] ? replaceWith(swap.options[0]) : look.pieces.filter((p) => p.id !== piece.id), preferred: swap.options[0] })}>
                    {t(today === "today" ? "today.swap.notToday" : "today.swap.notTomorrow")}
                  </Button>
                  {swap.options.length > 0 && (
                    <>
                      <p id="swap-options" className="sr-only">{t("today.swap.choose")}</p>
                      <ul aria-labelledby="swap-options" className="no-bar -mx-4 mt-3 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1">
                        {swap.options.map((option) => (
                          <li key={option.id} className="w-30 shrink-0 snap-start">
                            <button type="button" className="block w-full text-left transition-opacity active:opacity-60" onClick={() => onSwap({ notToday: false, acceptMore: false, target: replaceWith(option), preferred: option })}>
                              <span className="block h-20 short:h-13 rounded-image bg-tile shadow-image p-2"><GarmentPicture piece={option} eager /></span>
                              <span className="mt-1 line-clamp-2 block hyphens-auto break-words text-small font-medium">{option.label}</span>
                              {option.note && <span className="block text-small text-muted">{option.note}</span>}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              )}

              {swap?.kind === "preview" && (
                <>
                  <p className="mt-2">{t("today.swap.together")}</p>
                  <ul className="mt-3 space-y-3">
                    {swap.changes.map((change) => {
                      const [from, to] = [name(change.from, look.pieces), change.to ? name(change.to, swap.look) : undefined];
                      return (
                        <li key={change.slot} className="flex items-center gap-3">
                          {[from, to].map((p, i) => p && <span key={i} className="h-16 w-16 shrink-0 rounded-image bg-tile shadow-image p-1"><GarmentPicture piece={p} eager /></span>)}
                          <span className="text-small"><span className="text-muted">{from?.label} → </span>{to ? to.label : t("today.swap.dropped")}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <Button size="tall" onClick={onClose}>{t("common.keep")}</Button>
                    <Button size="tall" look="primary" onClick={() => onSwap({ notToday: true, acceptMore: true, target: swap.look })}>{t(swap.changes.length === 2 ? "today.swap.both" : "today.swap.all")}</Button>
                  </div>
                </>
              )}

              {swap?.kind === "none" && (
                <>
                  <p className="mt-2">{swap.text}</p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button size="tall" className="flex-1" onClick={onClose}>{t("common.keep")}</Button>
                    {!pinned && <Link href="/schrank" className={buttonStyle({ size: "tall", className: "flex-1" })}>{t("today.swap.closet")}</Link>}
                  </div>
                </>
              )}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
