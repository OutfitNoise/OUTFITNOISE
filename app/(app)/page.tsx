import { Fingerprint } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ActionRow } from "@/components/action-row";
import { DayScreen } from "@/components/today/day-screen";
import { Recent } from "@/components/today/recent";
import { ThemeHint } from "@/components/themes/theme-hint";
import { FirstItem } from "@/components/wardrobe/first-item";
import { Localized } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { stepText } from "@/lib/domain/style-profile";
import { STEPS } from "@/lib/domain/style-questions";
import { loadDayPage } from "@/lib/server/day-page";
import { getProfile } from "@/lib/server/profile";

export default async function Today({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const day = (await searchParams).tag === "morgen" ? "tomorrow" : "today";
  const user = await requirePageUser();
  const profile = await runAsUser(user.id, (tx) => getProfile(tx, user.id));
  // Once, for new and existing accounts, and on from where the person stopped. "Later" and finishing both end it.
  if (profile.onboarding === "open") redirect(!profile.themeUpdatedAt ? "/start" : profile.onboardingStep ? "/stil/fragen" : "/start/ki");
  const t = await getT();
  const view = await loadDayPage(user.id, day);
  if (view.itemCount === 0) return <FirstItem />;
  return (
    <Localized use={["today"]}>
      <DayScreen key={`${day}-${view.day}-${view.itemCount}`} day={day} initial={view} name={(profile.displayName || user.name).split(" ")[0]} />
      {/* On phones the confirm button floats above the navigation, so the page ends below both. */}
      <div className="page max-w-7xl space-y-10 max-lg:pb-[calc(var(--dock)+env(safe-area-inset-bottom)+6.5rem)]">
        {profile.onboarding === "later" && <div className="border-t border-line"><ActionRow href="/stil/fragen" Icon={Fingerprint} title={t("today.resume")} text={t("today.resumeText", { step: stepText(t, (STEPS[profile.onboardingStep] ?? STEPS[0]).id, "title") })} /></div>}
        {!profile.themeUpdatedAt && <ThemeHint />}
        <Suspense><Recent userId={user.id} /></Suspense>
      </div>
    </Localized>
  );
}
