import type { Metadata } from "next";
import Link from "next/link";
import { OutfitList, type OutfitCard } from "@/components/outfits/outfit-list";
import { buttonStyle } from "@/components/style";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { blockOf } from "@/lib/domain/rules";
import { garmentLabel } from "@/lib/domain/explain";
import { pieceView } from "@/lib/server/day-view";
import { listOutfits } from "@/lib/server/outfits";
import { loadDayContext } from "@/lib/server/day-context";

export const metadata: Metadata = { title: "Outfits" };
export default async function Outfits() {
  const { id } = await requirePageUser();
  const cards = await runAsUser(id, async (tx): Promise<OutfitCard[]> => {
    const context = await loadDayContext(tx, id, "today");
    return (await listOutfits(tx)).map((o) => {
      const garments = o.itemIds.map((i) => context.byId.get(i)!).filter(Boolean);
      const away = garments.filter((g) => blockOf(g, context.search.restrictions));
      return { id: o.id, title: o.title, saved: o.saved, wornDays: o.wornDays, pieces: garments.map((g) => pieceView(g)), missing: away.map(garmentLabel) };
    });
  });
  return (
    <div className="page max-w-7xl">
      <h1>Outfits</h1>
      <p className="meta mt-1 text-muted">{cards.length === 1 ? "1 Look" : `${cards.length} Looks`}</p>
      <div className="mt-5 grid gap-3 sm:flex">
        <Link href="/outfits/neu" className={buttonStyle({ look: "primary", size: "tall" })}>Selbst zusammenstellen</Link>
        <Link href="/outfits/kritik" className={buttonStyle({ size: "tall" })}>Outfit-Foto beurteilen</Link>
      </div>
      <OutfitList cards={cards} />
    </div>
  );
}
