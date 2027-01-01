import { CircleDashed } from "lucide-react";
import { MiniCollage } from "@/components/today/collage";
import { cn } from "@/components/ui";
import type { PieceView } from "@/lib/server/day-view";

/** The look of a day. Without one, an empty frame keeps its place. */
export const LookPicture = ({ pieces, className }: { pieces: PieceView[]; className?: string }) => (pieces.length > 0
  ? <span className={cn("block rounded-image bg-tile p-1.5 shadow-image", className)}><MiniCollage pieces={pieces} className="h-full w-full" /></span>
  : <span aria-hidden className={cn("grid place-items-center rounded-image border border-control text-muted", className)}><CircleDashed className="size-6" /></span>);
