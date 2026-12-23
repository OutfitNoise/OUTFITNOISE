"use client";
import type { CSSProperties } from "react";
import { cn } from "@/components/style";
import { useT } from "@/i18n/client";
import type { Crop } from "@/lib/domain/types";

export type Pictured = { mediaId: string | null; /** A picture that exists only in this browser so far. */ src?: string; cutout: boolean; aspect: number | null; crop: Crop | null; colorHex: string | null; label: string };

/**
 * Shows a garment as large as its box allows without cutting or stretching it: the cutout on its own, otherwise the
 * chosen part of the photo. The parent needs a fixed size. Decorative here, because the label always stands beside it.
 */
export function GarmentPicture({ piece, align = "center", eager, large, className }: {
  piece: Pictured; align?: "center" | "top" | "bottom"; eager?: boolean; large?: boolean; className?: string;
}) {
  const t = useT();
  const crop = piece.cutout ? null : piece.crop;
  const ratio = (piece.mediaId || piece.src) && piece.aspect ? (piece.aspect * (crop?.width ?? 1)) / (crop?.height ?? 1) : 0.8;
  const frame: CSSProperties = { aspectRatio: ratio, width: `min(100cqw, ${ratio * 100}cqh)` };
  return (
    <span className={cn("@container-size flex h-full w-full justify-center", { center: "items-center", top: "items-start", bottom: "items-end" }[align], className)}>
      <span className={"relative block shrink-0 overflow-hidden"} style={frame}>
        {piece.mediaId || piece.src ? (
          <img
            src={piece.src ?? `/api/media/${piece.mediaId}?variant=${piece.cutout ? "cutout" : large ? "full" : "card"}`}
            alt="" draggable={false} decoding="async" loading={eager ? "eager" : "lazy"}
            className={"absolute max-w-none select-none"}
            style={crop
              ? { width: `${100 / crop.width}%`, height: `${100 / crop.height}%`, left: `${(-crop.x / crop.width) * 100}%`, top: `${(-crop.y / crop.height) * 100}%` }
              : { inset: 0, width: "100%", height: "100%" }}
          />
        ) : (
          <span className="grid h-full w-full place-items-center p-1 text-center text-small text-on-tile" style={{ borderBottom: `0.5rem solid ${piece.colorHex ?? "var(--border-interactive)"}` }}>{t("wardrobe.photo.none")}</span>
        )}
      </span>
    </span>
  );
}
