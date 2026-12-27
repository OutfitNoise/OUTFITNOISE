import { Builder } from "@/components/outfits/builder";
import { PageHeader } from "@/components/page-header";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { isByAi } from "@/lib/server/day-page";
import { pieceView } from "@/lib/server/day-view";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("builder");
/** `teil`: the piece in the closet somebody came from. `teile`: the pieces of a whole look. */
export default async function NewOutfit({ searchParams }: { searchParams: Promise<{ teil?: string | string[]; teile?: string | string[] }> }) {
  const { id } = await requirePageUser();
  const t = await getT();
  const { wardrobe, byAi } = await runAsUser(id, async (tx) => ({ wardrobe: await loadWardrobe(tx), byAi: await isByAi(tx, id) }));
  const garments = wardrobe.map((g) => pieceView(t, g));
  const { teil, teile = "" } = await searchParams;
  const lead = garments.find((g) => g.id === teil)?.id ?? null;
  const start = [lead, ...String(teile).split(",")];
  return (
    <div className="page max-w-6xl">
      <PageHeader title={t("metadata.builder")} back={lead ? `/schrank?teil=${lead}` : "/outfits"} backLabel={t(lead ? "navigation.closet" : "navigation.outfits")} />
      <Localized use={["outfits"]}><Builder garments={garments} start={garments.filter((g) => start.includes(g.id)).map((g) => g.id)} lead={lead} byAi={byAi} /></Localized>
    </div>
  );
}
