"use client";
import { useState } from "react";
import { setCropAction } from "@/app/actions/wardrobe";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { MIN_CROP, type Crop } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";

export const FULL: Crop = { x: 0, y: 0, width: 1, height: 1 };
const EDGES = ["left", "right", "top", "bottom"] as const;

/** Four sliders instead of drag handles: works with a thumb, a keyboard and a screen reader alike. */
export function CropSliders({ crop, onChange }: { crop: Crop; onChange: (crop: Crop) => void }) {
  const t = useT();
  const cut = { left: crop.x, top: crop.y, right: 1 - crop.x - crop.width, bottom: 1 - crop.y - crop.height };
  const OPPOSITE = { left: "right", right: "left", top: "bottom", bottom: "top" } as const;
  const move = (edge: keyof typeof cut, value: number) => {
    const next = { ...cut, [edge]: Math.min(value, 1 - MIN_CROP - cut[OPPOSITE[edge]]) };
    onChange({ x: next.left, y: next.top, width: 1 - next.left - next.right, height: 1 - next.top - next.bottom });
  };
  return (
    <div className="grid grid-cols-2 gap-x-5 gap-y-2">
      {EDGES.map((edge) => (
        <label key={edge} className="block text-small">{t(`wardrobe.crop.${edge}`)}
          <input type="range" min={0} max={90} value={Math.round(cut[edge] * 100)} aria-valuetext={t("wardrobe.crop.percent", { value: Math.round(cut[edge] * 100) })} onChange={(e) => move(edge, Number(e.target.value) / 100)} className="block h-11 w-full accent-primary" />
        </label>
      ))}
    </div>
  );
}

export function CropEditor({ item, label, onDone }: { item: WardrobeItem; label: string; onDone: () => void }) {
  const t = useT();
  const [crop, setCrop] = useState(item.crop ?? FULL);
  const [error, setError] = useState(false);
  const save = (value: Crop | null) => setCropAction(item.id, value).then(onDone, () => setError(true));
  return (
    <div>
      <div className="h-72 rounded-image bg-tile shadow-image p-3"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: false, aspect: item.aspect, colorHex: item.colorHex, label, crop }} large eager /></div>
      <div className="mt-3"><CropSliders crop={crop} onChange={setCrop} /></div>
      {error && <Message tone="error">{t("wardrobe.crop.notSaved")}</Message>}
      <div className="mt-2 flex gap-3">
        <Button className="flex-1" onClick={() => void save(null)}>{t("wardrobe.crop.whole")}</Button>
        <Button look="primary" className="flex-1" onClick={() => void save(crop)}>{t("wardrobe.crop.save")}</Button>
      </div>
    </div>
  );
}
