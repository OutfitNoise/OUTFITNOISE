import Link from "next/link";
import { redirect } from "next/navigation";
import { LanguageList } from "@/components/language-switcher";
import { StartFrame } from "@/components/start-frame";
import { buttonStyle } from "@/components/style";
import { titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { getProfile } from "@/lib/server/profile";

export const generateMetadata = titled("start");

/** First step after the account: the language, so that everything after it can be read. A choice counts at once. */
export default async function StartWithLanguage() {
  const user = await requirePageUser();
  const profile = await runAsUser(user.id, (tx) => getProfile(tx, user.id));
  if (profile.onboarding !== "open") redirect("/einstellungen#sprache");
  const t = await getT();
  return (
    <StartFrame step={1} title={t("start.language.title")} lead={<p>{t("start.language.lead")}</p>}>
      <div className="overflow-clip rounded-card border border-line"><LanguageList /></div>
      <Link href="/start/design" className={buttonStyle({ look: "primary", size: "tall", className: "mt-8 w-full" })}>{t("common.next")}</Link>
    </StartFrame>
  );
}
