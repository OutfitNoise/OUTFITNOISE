"use client";
import { GarmentPicture } from "@/components/garment-picture";
import { Sheet } from "@/components/ui";
import { SLOT_LABEL } from "@/lib/domain/explain";
import type { PieceView } from "@/lib/server/day-view";

/** The labelled way to the same swap tray, for everyone who does not think of tapping the picture. */
export function PiecePicker({ pieces, pinnedId, open, onOpenChange, onPick }: {
  pieces: PieceView[]; pinnedId: string | null; open: boolean; onOpenChange: (open: boolean) => void; onPick: (piece: PieceView) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Was möchtest du tauschen?">
      <ul className="divide-y divide-line">
        {pieces.map((p) => (
          <li key={p.id}>
            <button type="button" onClick={() => onPick(p)} className="flex w-full items-center gap-4 py-2 text-left active:opacity-60">
              <span className="h-14 w-14 shrink-0 rounded-lg bg-surface p-1"><GarmentPicture piece={p} eager /></span>
              <span><span className="block text-small text-muted">{SLOT_LABEL[p.slot]}{p.id === pinnedId && ", gesetzt"}</span>{p.label}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
