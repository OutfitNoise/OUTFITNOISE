"use client";
import { Pin } from "lucide-react";
import { useRef, type CSSProperties } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { cn } from "@/components/ui";
import { useT } from "@/i18n/client";
import { flatLay, LAY_RATIO, type Box } from "@/lib/domain/flat-lay";
import type { PieceView } from "@/lib/server/day-view";

/** The largest area of the flat lay that fits into its parent, in the middle. The parent is a size container. */
const AREA: CSSProperties = { aspectRatio: LAY_RATIO, width: `min(100cqw, ${LAY_RATIO * 100}cqh)` };
const placeAt = ({ left, top, width, height }: Box): CSSProperties => ({ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` });

export function pieceKey(piece: PieceView, pieces: PieceView[]) {
  return `${piece.slot}-${pieces.filter((p) => p.slot === piece.slot).indexOf(piece)}`;
}

export function Collage({ pieces, outerOff, pinnedId, selectedId, onPick, onSwipe, className }: {
  pieces: PieceView[]; outerOff: boolean; pinnedId: string | null; selectedId: string | null;
  onPick: (piece: PieceView, trigger: HTMLElement) => void; onSwipe: (direction: 1 | -1) => void; className?: string;
}) {
  const t = useT();
  const start = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const boxes = flatLay(pieces);
  const outerBox = outerOff ? boxes[pieces.findIndex((p) => p.slot === "outer")] : undefined;
  return (
    <div
      data-tile className={cn("[touch-action:pan-y] rounded-image bg-tile shadow-image p-3", className)}
      onPointerDown={(e) => { start.current = { x: e.clientX, y: e.clientY }; swiped.current = false; }}
      onPointerUp={(e) => {
        const from = start.current;
        start.current = null;
        if (!from || e.pointerType === "mouse") return;
        const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
        if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
        swiped.current = true;
        onSwipe(dx < 0 ? 1 : -1);
      }}
      onClickCapture={(e) => { if (swiped.current) { e.stopPropagation(); e.preventDefault(); swiped.current = false; } }}
    >
      <div className="@container-size grid h-full w-full place-items-center">
        <ul aria-label={t("today.look.label")} className="relative" style={AREA}>
          {pieces.map((piece, i) => {
            const box = boxes[i];
            const aside = outerOff && piece.slot === "outer";
            const style: CSSProperties = { ...placeAt(box), transform: aside ? "scale(0.46)" : undefined };
            return (
              <li key={pieceKey(piece, pieces)} data-piece={pieceKey(piece, pieces)} className="absolute origin-top-left transition-transform duration-(--motion-slow)" style={style}>
                <button
                  type="button" onClick={(e) => onPick(piece, e.currentTarget)} aria-haspopup="dialog" aria-expanded={selectedId === piece.id}
                  aria-label={t("today.look.piece", { name: [piece.label, piece.detail].filter(Boolean).join(", "), pinned: String(piece.id === pinnedId), off: String(aside) })}
                  className={cn("block h-full w-full transition-opacity active:opacity-70", selectedId === piece.id && "outline-3 outline-offset-2 outline-on-tile")}
                >
                  <span key={piece.id} className="block h-full w-full motion-safe:animate-appear"><GarmentPicture piece={piece} align={box.align} eager /></span>
                </button>
                {piece.id === pinnedId && (
                  <span aria-hidden className="pointer-events-none absolute right-0 top-0 inline-flex items-center gap-1 meta rounded-badge bg-raised px-2 py-1 text-ink"><Pin className="size-3.5" />{t("today.look.pinned")}</span>
                )}
              </li>
            );
          })}
          {outerBox && <li aria-hidden style={{ left: `${outerBox.left + outerBox.width / 2}%`, top: `${outerBox.top + 6}%` }} className="pointer-events-none absolute z-10 rounded-badge bg-on-tile px-1.5 meta text-tile motion-safe:animate-appear">{t("today.look.off")}</li>}
        </ul>
      </div>
    </div>
  );
}

/** The same arrangement as a picture without controls. */
export function MiniCollage({ pieces, className, eager = true }: { pieces: PieceView[]; className?: string; eager?: boolean }) {
  const boxes = flatLay(pieces);
  return (
    <span aria-hidden className={cn("@container-size grid place-items-center", className)}>
      <span className="relative block" style={AREA}>
        {pieces.map((piece, i) => (
          <span key={pieceKey(piece, pieces)} className="absolute" style={placeAt(boxes[i])}>
            <GarmentPicture piece={piece} align={boxes[i].align} eager={eager} />
          </span>
        ))}
      </span>
    </span>
  );
}
