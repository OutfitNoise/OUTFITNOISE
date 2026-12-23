"use client";
import { Pin } from "lucide-react";
import { useRef, type CSSProperties } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { cn } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { PieceView } from "@/lib/server/day-view";

type Box = { left: number; top: number; width: number; height: number; z: number; align: "top" | "center" | "bottom" };

/** Fixed places in percent. They depend on the slots only, so a replacement never moves anything else. */
export function boxOf(piece: PieceView, pieces: PieceView[]): Box {
  const has = (slot: PieceView["slot"]) => pieces.some((p) => p.slot === slot);
  switch (piece.slot) {
    case "bottom":
    case "dress": return { left: 56, top: 0, width: 44, height: 100, z: 1, align: "top" };
    case "outer": return { left: 0, top: 0, width: 47, height: piece.long ? 66 : 50, z: 4, align: "top" };
    case "mid": return has("outer") ? { left: 11, top: 25, width: 46, height: 47, z: 3, align: "top" } : { left: 0, top: 4, width: 50, height: 56, z: 3, align: "top" };
    case "top":
      if (has("mid")) return has("outer") ? { left: 18, top: 47, width: 38, height: 30, z: 2, align: "bottom" } : { left: 12, top: 34, width: 42, height: 40, z: 2, align: "bottom" };
      return has("outer") ? { left: 11, top: 25, width: 46, height: 47, z: 3, align: "top" } : { left: 0, top: 6, width: 52, height: 58, z: 3, align: "top" };
    case "shoes": return { left: 0, top: 79, width: 46, height: 21, z: 5, align: "bottom" };
    case "accessory": {
      const n = pieces.filter((p) => p.slot === "accessory").indexOf(piece);
      return { left: 42 + n * 4, top: 76 - n * 18, width: 18, height: 17, z: 6, align: "center" };
    }
  }
}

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
  return (
    <div
      data-tile className={cn("touch-pan-y rounded-image bg-tile shadow-image p-3", className)}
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
      <ul aria-label={t("today.look.label")} className="relative h-full w-full">
        {pieces.map((piece) => {
          const box = boxOf(piece, pieces);
          const aside = outerOff && piece.slot === "outer";
          const style: CSSProperties = {
            left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%`, zIndex: box.z,
            transform: aside ? "scale(0.46)" : undefined,
          };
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
        {outerOff && <li aria-hidden className="pointer-events-none absolute left-[24%] top-[6%] z-10 rounded-badge bg-on-tile px-1.5 meta text-tile motion-safe:animate-appear">{t("today.look.off")}</li>}
      </ul>
    </div>
  );
}

/** The same arrangement as a small picture. */
export function MiniCollage({ pieces, className, eager = true }: { pieces: PieceView[]; className?: string; eager?: boolean }) {
  return (
    <span aria-hidden className={cn("relative block", className)}>
      {pieces.map((piece) => {
        const box = boxOf(piece, pieces);
        return (
          <span key={pieceKey(piece, pieces)} className="absolute" style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%`, zIndex: box.z }}>
            <GarmentPicture piece={piece} align={box.align} eager={eager} />
          </span>
        );
      })}
    </span>
  );
}
