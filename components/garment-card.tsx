import type { ReactNode } from "react";
import { GarmentPicture, type Pictured } from "@/components/garment-picture";
import { cn } from "@/components/style";

/** A garment in a list: picture, brand, name, one line of state. The control around it belongs to the place. */
export const GarmentCard = ({ piece, name, brand, note, selected, faded }: { piece: Pictured; name: ReactNode; brand?: string | null; note?: ReactNode; selected?: boolean; faded?: boolean }) => (
  <>
    <span className={cn("block aspect-4/5 rounded-image bg-tile p-2 shadow-image", selected && "ring-3 ring-inset ring-primary", faded && "opacity-60")}><GarmentPicture piece={piece} /></span>
    {brand && <span className="meta mt-2 block truncate text-muted">{brand}</span>}
    <span className={cn("line-clamp-2 block hyphens-auto break-words type-name text-action", brand ? "mt-0.5" : "mt-2")}>{name}</span>
    {note && <span className="mt-0.5 block text-small text-muted">{note}</span>}
  </>
);
