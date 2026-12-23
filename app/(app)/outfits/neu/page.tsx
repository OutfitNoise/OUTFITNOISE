import { Builder } from "@/components/outfits/builder";
import { PageHeader } from "@/components/page-header";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { pieceView } from "@/lib/server/day-view";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("builder");
export default async function NewOutfit({ searchParams }: { searchParams: Promise<{ teile?: string }> }) {
  const { id } = await requirePageUser();
  const t = await getT();
  const garments = (await runAsUser(id, loadWardrobe)).map((g) => pieceView(t, g));
  const start = ((await searchParams).teile ?? "").split(",");
  return (
    <div className="page max-w-6xl">
      <PageHeader title={t("metadata.builder")} back="/outfits" backLabel={t("navigation.outfits")} />
      <Localized use={["outfits"]}><Builder garments={garments} start={garments.filter((g) => start.includes(g.id)).map((g) => g.id)} /></Localized>
    </div>
  );
}
