import Link from "next/link";
import { Recreate } from "@/components/outfits/recreate";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { canSearch } from "@/lib/ai/search-dialect";
import { requirePageUser } from "@/lib/auth/session";
import { items } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { sheetsAllowed } from "@/lib/server/ai-looks";
import { isByAi } from "@/lib/server/day-page";

export const generateMetadata = titled("recreate");
export default async function RecreatePage() {
  const { id } = await requirePageUser();
  const t = await getT();
  const { ai, pieces, withPictures } = await runAsUser(id, async (tx) => ({
    ai: await readAiSettings(tx, id), pieces: await tx.$count(items), withPictures: await isByAi(tx, id) && await sheetsAllowed(tx, id) > 0,
  }));
  const way = (text: string, href: string, label: string) => (
    <div className="mt-6 max-w-prose">
      <p>{text}</p>
      <Link href={href} className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>{label}</Link>
    </div>
  );
  return (
    <div className="page max-w-6xl">
      <PageHeader title={t("metadata.recreate")} back="/outfits" backLabel={t("navigation.outfits")} />
      <p className="mt-2 max-w-prose text-secondary">{t("outfits.recreate.intro")}</p>
      {!ai?.visionModel ? way(t("outfits.critique.needsAi"), "/einstellungen#ki", t("noise.setUp"))
        : !pieces ? way(t("outfits.recreate.emptyCloset"), "/schrank?neu=1", t("wardrobe.add"))
        : <Localized use={["outfits"]}><Recreate owner={id} receiver={new URL(ai.baseUrl).host} withPictures={withPictures} canSearch={canSearch(ai)} /></Localized>}
    </div>
  );
}
