import type { Metadata } from "next";
import { Questions } from "@/components/style-profile/questions";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { toAnswers } from "@/lib/domain/style-profile";
import { getProfile } from "@/lib/server/profile";

export const metadata: Metadata = { title: "Dein Stilprofil" };

/** Outside the app shell on purpose: these questions have the whole screen. */
export default async function StyleQuestions({ searchParams }: { searchParams: Promise<{ nur?: string }> }) {
  const only = (await searchParams).nur === "1";
  const user = await requirePageUser();
  const profile = await runAsUser(user.id, (tx) => getProfile(tx, user.id));
  return <Questions initial={toAnswers({ ...profile, displayName: profile.displayName || user.name })} startAt={profile.onboardingStep} only={only} />;
}
