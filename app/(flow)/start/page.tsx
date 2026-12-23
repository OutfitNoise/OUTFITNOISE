import Link from "next/link";
import { redirect } from "next/navigation";
import { AiSection } from "@/components/settings/ai-section";
import { StartFrame } from "@/components/start-frame";
import { buttonStyle } from "@/components/style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { defaultProviderOffer } from "@/lib/ai/client";
import { readAiSettings } from "@/lib/ai/credentials";
import { tokensUsed } from "@/lib/ai/limits";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { getProfile } from "@/lib/server/profile";

export const generateMetadata = titled("start");

/** First step after the account: the own AI provider with its test. The app works without one, so nobody has to stay here. */
export default async function StartWithAi() {
  const user = await requirePageUser();
  const { profile, ai, tokens } = await runAsUser(user.id, async (tx) => ({ profile: await getProfile(tx, user.id), ai: await readAiSettings(tx, user.id), tokens: await tokensUsed(tx) }));
  if (profile.onboarding !== "open") redirect("/einstellungen#ki");
  const t = await getT();
  return (
    <Localized use={["settings", "aiErrors"]}>
      <StartFrame step={1} title={t("start.ai.title")} lead={<p>{t("start.ai.lead")}</p>}>
        <AiSection settings={ai} offer={defaultProviderOffer()} tokens={tokens} />
        <Link href="/start/design" className={buttonStyle({ look: ai ? "primary" : "quiet", size: "tall", className: "mt-8 w-full" })}>{t(ai ? "common.next" : "start.ai.later")}</Link>
      </StartFrame>
    </Localized>
  );
}
