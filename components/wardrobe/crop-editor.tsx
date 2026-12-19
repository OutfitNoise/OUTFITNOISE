"use client";
import { useState } from "react";
import { setCropAction } from "@/app/actions/wardrobe";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Message } from "@/components/ui";
import type { Crop } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";

const FULL: Crop = { x: 0, y: 0, width: 1, height: 1 };
const EDGES = [["left", "Links"], ["right", "Rechts"], ["top", "Oben"], ["bottom", "Unten"]] as const;

/** Four sliders instead of drag handles: works with a thumb, a keyboard and a screen reader alike. */
export function CropEditor({ item, label, onDone }: { item: WardrobeItem; label: string; onDone: () => void }) {
  const start = item.crop ?? FULL;
  const [cut, setCut] = useState({ left: start.x, top: start.y, right: 1 - start.x - start.width, bottom: 1 - start.y - start.height });
  const [error, setError] = useState(false);
  const crop: Crop = { x: cut.left, y: cut.top, width: 1 - cut.left - cut.right, height: 1 - cut.top - cut.bottom };
  const save = (value: Crop | null) => setCropAction(item.id, value).then(onDone, () => setError(true));
  return (
    <div>
      <div className="h-72 rounded-2xl bg-surface p-3"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: false, aspect: item.aspect, colorHex: item.colorHex, label, crop }} large eager /></div>
      <div className="mt-3 grid grid-cols-2 gap-x-5 gap-y-2">
        {EDGES.map(([edge, name]) => (
          <label key={edge} className="block text-small">{name} abschneiden
            <input type="range" min={0} max={45} value={Math.round(cut[edge] * 100)} aria-valuetext={`${Math.round(cut[edge] * 100)} Prozent`} onChange={(e) => setCut({ ...cut, [edge]: Number(e.target.value) / 100 })} className="block h-11 w-full accent-accent" />
          </label>
        ))}
      </div>
      {error && <Message tone="error">Nicht gespeichert. Versuch es noch einmal.</Message>}
      <div className="mt-2 flex gap-3">
        <Button className="flex-1" onClick={() => void save(null)}>Ganzes Foto</Button>
        <Button look="primary" className="flex-1" onClick={() => void save(crop)}>Ausschnitt speichern</Button>
      </div>
    </div>
  );
}
