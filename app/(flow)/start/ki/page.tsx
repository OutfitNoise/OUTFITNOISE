import Link from "next/link";
import { redirect } from "next/navigation";
import { AiSection } from "@/components/settings/ai-section";
import { StartFrame } from "@/components/start-frame";
import { buttonStyle } from "@/components/style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { readAiSection } from "@/lib/server/ai-section";
import { getProfile } from "@/lib/server/profile";

export const generateMetadata = titled("start");

/** Third step: the own AI provider with its test. The app works without one, so nobody has to stay here. */
export default async function StartWithAi({ searchParams }: { searchParams: Promise<{ openrouter?: string | string[] }> }) {
  const user = await requirePageUser();
  const query = await searchParams;
  const { profile, ai } = await runAsUser(user.id, async (tx) => ({ profile: await getProfile(tx, user.id), ai: await readAiSection(tx, user.id, query) }));
  if (profile.onboarding !== "open") redirect("/einstellungen#ki");
  const t = await getT();
  const ready = !!ai.setup.provider || ai.setup.chatgpt?.state === "connected";
  return (
    <Localized use={["settings", "aiErrors"]}>
      <StartFrame step={3} title={t("start.ai.title")} lead={<p>{t("start.ai.lead")}</p>}>
        <AiSection {...ai} start />
        <Link href="/stil/fragen" className={buttonStyle({ look: ready ? "primary" : "quiet", size: "tall", className: "mt-8 w-full" })}>{t(ready ? "common.next" : "start.ai.later")}</Link>
      </StartFrame>
    </Localized>
  );
}
