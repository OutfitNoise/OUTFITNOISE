import { Fingerprint } from "lucide-react";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ActionRow } from "@/components/action-row";
import { DayScreen } from "@/components/today/day-screen";
import { Recent } from "@/components/today/recent";
import { FirstItem } from "@/components/wardrobe/first-item";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { STEPS } from "@/lib/domain/style-questions";
import { loadDayPage } from "@/lib/server/day-page";
import { getProfile } from "@/lib/server/profile";

export default async function Today({ searchParams }: { searchParams: Promise<{ tag?: string }> }) {
  const day = (await searchParams).tag === "morgen" ? "tomorrow" : "today";
  const user = await requirePageUser();
  const profile = await runAsUser(user.id, (tx) => getProfile(tx, user.id));
  // Once, for new and existing accounts. "Später" and finishing both end it.
  if (profile.onboarding === "open") redirect("/stil/fragen");
  const view = await loadDayPage(user.id, day);
  if (view.itemCount === 0) return <FirstItem />;
  return (
    <>
      <DayScreen key={`${day}-${view.day}-${view.itemCount}`} day={day} initial={view} name={(profile.displayName || user.name).split(" ")[0]} />
      {/* On phones the confirm button floats above the navigation, so the page ends below both. */}
      <div className="page max-w-7xl space-y-10 max-lg:pb-[calc(var(--dock)+env(safe-area-inset-bottom)+6.5rem)]">
        {profile.onboarding === "later" && <div className="border-t border-line"><ActionRow href="/stil/fragen" Icon={Fingerprint} title="Stilprofil fortsetzen" text={`Weiter bei „${(STEPS[profile.onboardingStep] ?? STEPS[0]).title}“`} /></div>}
        <Suspense><Recent userId={user.id} /></Suspense>
      </div>
    </>
  );
}
