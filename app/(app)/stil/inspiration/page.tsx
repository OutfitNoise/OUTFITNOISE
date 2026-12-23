import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { Inspiration } from "@/components/style-profile/inspiration";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";

export const generateMetadata = titled("inspiration");
export default async function InspirationPage() {
  const { id } = await requirePageUser();
  const t = await getT();
  const ai = await runAsUser(id, (tx) => readAiSettings(tx, id));
  return (
    <div className="page max-w-2xl">
      <PageHeader title={t("styleProfile.page.fromPictures")} back="/stil" backLabel={t("metadata.style")} />
      <p className="mt-3 max-w-prose text-secondary">{t("styleProfile.inspiration.intro")}</p>
      {ai?.visionModel ? <Localized use={["styleProfile"]}><Inspiration owner={id} receiver={new URL(ai.baseUrl).host} /></Localized> : (
        <div className="mt-6">
          <p>{t("styleProfile.inspiration.needsAi")}</p>
          <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>{t("styleProfile.inspiration.setUpAi")}</Link>
        </div>
      )}
    </div>
  );
}
