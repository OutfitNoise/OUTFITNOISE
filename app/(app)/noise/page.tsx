import { Bookmark, CalendarCheck, Fingerprint, KeyRound, ScanLine, Star } from "lucide-react";
import Link from "next/link";
import { ActionRow } from "@/components/action-row";
import { Chat } from "@/components/noise/chat";
import { buttonStyle } from "@/components/style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { CHATGPT_USAGE_URL } from "@/lib/ai/chatgpt-errors";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { chatView, ratingState, stateView } from "@/lib/server/chat";
import { loadDayContext } from "@/lib/server/day-context";

export const generateMetadata = titled("noise");
const isId = (value: string) => /^[0-9a-f-]{36}$/i.test(value);

export default async function Noise({ searchParams }: { searchParams: Promise<{ beurteilung?: string; teile?: string }> }) {
  const { id } = await requirePageUser();
  const t = await getT();
  const { beurteilung = "", teile = "" } = await searchParams;
  const { ai, talk } = await runAsUser(id, async (tx) => {
    const ai = await readAiSettings(tx, id);
    if (!ai?.textModel) return { ai, talk: null };
    const { wardrobe, weather } = await loadDayContext(tx, id, "today");
    const view = await chatView(tx, t, wardrobe);
    const rated = isId(beurteilung) ? await ratingState(tx, beurteilung) : undefined;
    const chosen = teile.split(",").filter(isId).slice(0, 12);
    const start = rated ?? (chosen.length ? { current: chosen, keep: [], ratingId: null } : undefined);
    const example = wardrobe.find((g) => g.availability === "available" && !g.neverWear);
    return {
      ai,
      talk: {
        view: start ? { ...view, state: stateView(t, start, wardrobe) } : view,
        followUps: rated ? [t("noise.page.followUps.apply"), t("noise.page.followUps.main")] : start ? [t("noise.page.followUps.better"), t("noise.chat.chips.bolder")] : [],
        suggestions: wardrobe.length === 0 ? [t("noise.page.suggestions.first")]
          : [t("noise.page.suggestions.today"), ...(weather ? [t("noise.page.suggestions.weather")] : []), ...(example ? [t("noise.page.suggestions.combine", { name: garmentLabel(t, example) })] : []), t("noise.page.suggestions.missing")],
      },
    };
  });
  const host = ai && new URL(ai.baseUrl).host;
  const intro = (
    <>
      <p className="meta text-muted">{!ai?.visionModel && !ai?.textModel ? t("noise.page.notSetUp") : ai.access === "chatgpt" ? <>{t("noise.page.plan")} · <a href={CHATGPT_USAGE_URL} target="_blank" rel="noopener noreferrer" className="link">{t("settings.ai.chatgpt.usage")}</a></> : t("noise.page.connected", { host: host! })}</p>
      <h1 className="ornament mt-1 text-hero">{t("navigation.noise")}</h1>
      <p className="mt-3 max-w-prose text-secondary">{t("noise.page.intro")}</p>
      {talk && <p className="mt-3 max-w-prose text-small text-muted">{t.rich("noise.page.privacy", { host: host!, strong: (text) => <strong className="font-medium text-ink">{text}</strong> })}</p>}
      {ai && !ai.textModel && <p className="mt-3 max-w-prose text-secondary">{t.rich("noise.page.noModel", { link: (text) => <Link href="/einstellungen#ki" className="link">{text}</Link> })}</p>}
      {ai?.visionModel || ai?.textModel ? (
        <div className="mb-8 mt-8 border-t border-line">
          {ai.visionModel && <ActionRow href="/outfits/kritik" Icon={Star} title={t("noise.chat.rate")} text={t("noise.page.rateText")} />}
          {ai.visionModel && <ActionRow href="/schrank?neu=outfit" Icon={ScanLine} title={t("navigation.addSheet.scan")} text={t("noise.page.scanText")} />}
          <ActionRow href="/" Icon={CalendarCheck} title={t("noise.page.lookToday")} text={t(ai.rerankEnabled && ai.textModel ? "noise.page.withAi" : "noise.page.withoutAi")} />
          <ActionRow href="/stil" Icon={Fingerprint} title={t("navigation.styleDna")} text={t("noise.page.dnaText")} />
          <ActionRow href="/einstellungen/memory" Icon={Bookmark} title={t("metadata.memory")} text={t("noise.page.memoryText")} />
          <ActionRow href="/einstellungen#ki" Icon={KeyRound} title={t("noise.page.provider")} text={t("noise.page.providerText")} />
        </div>
      ) : (
        <div className="mt-8 border-y border-line py-6">
          <h2>{t("noise.page.none")}</h2>
          <p className="mt-2 max-w-prose text-secondary">{t("noise.page.noneText")}</p>
          <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>{t("noise.setUp")}</Link>
        </div>
      )}
    </>
  );
  if (!talk) return <div className="page max-w-3xl">{intro}</div>;
  return (
    // The composer sticks above the navigation, so the page itself ends there.
    <div className="page flex min-h-[calc(100dvh-3.5rem)] max-w-3xl flex-col max-lg:pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:min-h-dvh lg:pb-0">
      <Localized use={["noise", "metadata"]}><Chat key={beurteilung + teile} initial={talk.view} suggestions={talk.suggestions} followUps={talk.followUps} canSee={!!ai?.visionModel}>{intro}</Chat></Localized>
    </div>
  );
}
