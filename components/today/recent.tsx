import Link from "next/link";
import type { ReactNode } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { MiniCollage } from "@/components/today/collage";
import { getFormat, getT } from "@/i18n/server";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { pieceView } from "@/lib/server/day-view";
import { listOutfits } from "@/lib/server/outfits";
import { loadWardrobe } from "@/lib/server/wardrobe";

const COUNT = 8;
const Row = ({ title, all, href, children }: { title: string; all: string; href: string; children: ReactNode }) => (
  <section className="border-t border-line pt-5">
    <div className="flex flex-wrap items-baseline justify-between gap-x-4"><h2>{title}</h2><Link href={href} className="link inline-flex min-h-11 items-center text-small">{all}</Link></div>
    <ul className="no-bar -mx-4 mt-2 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-1 md:mx-0 md:scroll-px-0 md:px-0">{children}</ul>
  </section>
);
const card = "block w-36 shrink-0 snap-start active:opacity-60 lg:w-44";

/** Streamed after the look of the day, which never waits for it. */
export async function Recent({ userId }: { userId: string }) {
  const [t, format] = await Promise.all([getT(), getFormat()]);
  const { garments, outfits } = await runAsUser(userId, async (tx) => ({ garments: await loadWardrobe(tx), outfits: await listOutfits(tx) }));
  const byId = new Map(garments.map((g) => [g.id, g]));
  const worn = outfits.filter((o) => o.wornDays.length > 0).slice(0, COUNT);
  return (
    <>
      <Row title={t("today.recent.added")} all={t("today.recent.all")} href="/schrank">
        {garments.slice(0, COUNT).map((g) => (
          <li key={g.id}><Link href={`/schrank?teil=${g.id}`} className={card}>
            <span className="block aspect-4/5 bg-tile p-2"><GarmentPicture piece={pieceView(t, g)} /></span>
            <span className="mt-2 line-clamp-2 block hyphens-auto break-words font-condensed text-action font-semibold">{garmentLabel(t, g)}</span>
          </Link></li>
        ))}
      </Row>
      {worn.length > 0 && (
        <Row title={t("today.recent.worn")} all={t("today.recent.all")} href="/outfits">
          {worn.map((o) => (
            <li key={o.id}><Link href="/outfits" className={card}>
              <span className="block bg-tile p-2"><MiniCollage eager={false} pieces={o.itemIds.flatMap((i) => (byId.has(i) ? [pieceView(t, byId.get(i)!)] : []))} className="h-40 w-full lg:h-48" /></span>
              <span className="meta mt-2 block text-secondary">{format.shortMonthDay(o.wornDays[0])}</span>
              {o.title && <span className="block font-condensed text-action font-semibold">{o.title}</span>}
            </Link></li>
          ))}
        </Row>
      )}
    </>
  );
}
