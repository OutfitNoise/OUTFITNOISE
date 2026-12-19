"use client";
import { X } from "lucide-react";
import { Dialog } from "radix-ui";
import Link from "next/link";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, IconButton } from "@/components/ui";
import type { LookView, OptionView, PieceView } from "@/lib/server/day-view";

export type SwapIntent = { preferred?: OptionView; notToday: boolean; acceptMore: boolean; target: PieceView[] };

/** Opens below the collage and stays non-modal, so the current look remains visible and usable for comparison. */
export function SwapTray({ look, piece, pinned, today, onClose, onSwap, restoreFocus }: {
  look: LookView; piece: PieceView | null; pinned: boolean; today: string; onClose: () => void; onSwap: (intent: SwapIntent) => void; restoreFocus: () => void;
}) {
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
          className="fixed inset-x-0 bottom-0 z-40 mx-auto max-h-[52dvh] max-w-xl overflow-y-auto rounded-t-2xl bg-raised px-5 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_30px_rgb(0_0_0/0.18)] data-[state=open]:animate-rise lg:bottom-6 lg:right-6 lg:left-auto lg:w-md lg:rounded-2xl"
        >
          {piece && (
            <>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 pt-2">
                  <Dialog.Title className="leading-5">{piece.label}</Dialog.Title>
                  {piece.detail && <p className="text-small text-muted short:sr-only">{piece.detail}</p>}
                </div>
                <div className="-mr-3 flex shrink-0">
                  <Link href={`/schrank?teil=${piece.id}`} className="inline-flex min-h-11 items-center px-2 text-small text-accent underline underline-offset-4">Groß ansehen</Link>
                  <Dialog.Close asChild><IconButton label="Schließen"><X aria-hidden className="size-5" /></IconButton></Dialog.Close>
                </div>
              </div>

              {!swap && <p role="status" className="py-6 text-muted">Passende Teile werden gesucht …</p>}

              {swap?.kind === "replace" && (
                <>
                  <Button look="quiet" size="tall" className="mt-2 w-full" onClick={() => onSwap({ notToday: true, acceptMore: false, target: swap.options[0] ? replaceWith(swap.options[0]) : look.pieces.filter((p) => p.id !== piece.id), preferred: swap.options[0] })}>
                    {today === "today" ? "Heute nicht" : "Morgen nicht"}
                  </Button>
                  {swap.options.length > 0 && (
                    <>
                      <p id="swap-options" className="sr-only">Oder selbst wählen. Alles andere bleibt.</p>
                      <ul aria-labelledby="swap-options" className="no-bar -mx-5 mt-3 flex snap-x scroll-px-5 gap-3 overflow-x-auto px-5 pb-1">
                        {swap.options.map((option) => (
                          <li key={option.id} className="w-30 shrink-0 snap-start">
                            <button type="button" className="block w-full text-left transition-opacity active:opacity-60" onClick={() => onSwap({ notToday: false, acceptMore: false, target: replaceWith(option), preferred: option })}>
                              <span className="block h-20 rounded-lg short:h-13 bg-surface p-2"><GarmentPicture piece={option} eager /></span>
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
                  <p className="mt-2">Allein lässt sich das nicht tauschen. Zusammen geht es:</p>
                  <ul className="mt-3 space-y-3">
                    {swap.changes.map((change) => {
                      const [from, to] = [name(change.from, look.pieces), change.to ? name(change.to, swap.look) : undefined];
                      return (
                        <li key={change.slot} className="flex items-center gap-3">
                          {[from, to].map((p, i) => p && <span key={i} className="h-16 w-16 shrink-0 rounded-lg bg-surface p-1"><GarmentPicture piece={p} eager /></span>)}
                          <span className="text-small"><span className="text-muted">{from?.label} → </span>{to ? to.label : "fällt weg"}</span>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="mt-4 grid grid-cols-2 gap-3">
                    <Button size="tall" onClick={onClose}>Behalten</Button>
                    <Button size="tall" look="primary" onClick={() => onSwap({ notToday: true, acceptMore: true, target: swap.look })}>{swap.changes.length === 2 ? "Beides tauschen" : "Alles tauschen"}</Button>
                  </div>
                </>
              )}

              {swap?.kind === "none" && (
                <>
                  <p className="mt-2">{swap.text}</p>
                  <div className="mt-4 flex flex-wrap gap-3">
                    <Button size="tall" className="flex-1" onClick={onClose}>Behalten</Button>
                    {!pinned && <Link href="/schrank" className={buttonStyle({ size: "tall", className: "flex-1" })}>Zum Schrank</Link>}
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
