import Link from "next/link";
import { OutfitList, type OutfitCard } from "@/components/outfits/outfit-list";
import { buttonStyle } from "@/components/style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { blockOf } from "@/lib/domain/rules";
import { garmentLabel } from "@/lib/domain/explain";
import { pieceView } from "@/lib/server/day-view";
import { listOutfits } from "@/lib/server/outfits";
import { loadDayContext } from "@/lib/server/day-context";

export const generateMetadata = titled("outfits");
export default async function Outfits() {
  const { id } = await requirePageUser();
  const t = await getT();
  const cards = await runAsUser(id, async (tx): Promise<OutfitCard[]> => {
    const context = await loadDayContext(tx, id, "today");
    return (await listOutfits(tx)).map((o) => {
      const garments = o.itemIds.map((i) => context.byId.get(i)!).filter(Boolean);
      const away = garments.filter((g) => blockOf(g, context.search.restrictions));
      return { id: o.id, title: o.title, saved: o.saved, wornDays: o.wornDays, pieces: garments.map((g) => pieceView(t, g)), missing: away.map((g) => garmentLabel(t, g)) };
    });
  });
  return (
    <div className="page max-w-7xl">
      <h1 className="ornament">{t("navigation.outfits")}</h1>
      <p className="mt-2 max-w-prose text-secondary">{t("outfits.intro")}</p>
      <p className="meta mt-1 text-muted">{t("outfits.looks", { count: cards.length })}</p>
      <div className="mt-5 grid grid-cols-1 gap-3 hyphens-auto wrap-anywhere sm:flex">
        <Link href="/outfits/neu" className={buttonStyle({ look: "primary", size: "tall" })}>{t("metadata.builder")}</Link>
        <Link href="/outfits/nachbauen" className={buttonStyle({ size: "tall" })}>{t("metadata.recreate")}</Link>
        <Link href="/outfits/kritik" className={buttonStyle({ size: "tall" })}>{t("metadata.critique")}</Link>
      </div>
      <Localized use={["outfits"]}><OutfitList cards={cards} /></Localized>
    </div>
  );
}
