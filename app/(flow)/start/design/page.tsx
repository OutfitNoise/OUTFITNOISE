import { redirect } from "next/navigation";
import { StartFrame } from "@/components/start-frame";
import { ThemeStudio } from "@/components/themes/theme-studio";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { getProfile } from "@/lib/server/profile";

export const generateMetadata = titled("start");

/** Second step: the look, before the style questions, so that they already wear it. It says nothing about the taste in clothes. */
export default async function StartWithDesign() {
  const user = await requirePageUser();
  const profile = await runAsUser(user.id, (tx) => getProfile(tx, user.id));
  if (profile.onboarding !== "open") redirect("/einstellungen/erscheinungsbild");
  const t = await getT();
  return (
    <Localized use={["appearance", "themes", "navigation", "rating", "today", "wardrobe"]}>
      <StartFrame wide step={2} title={t("start.design.title")} lead={<><p className="type-name text-sub text-ink">{t("start.design.lead")}</p><p className="mt-2">{t("start.design.text")}</p></>}>
        <ThemeStudio next="/stil/fragen" />
      </StartFrame>
    </Localized>
  );
}
