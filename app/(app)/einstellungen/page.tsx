import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { AccountSection, type InvitationView } from "@/components/settings/account-section";
import { AiSection } from "@/components/settings/ai-section";
import { LearnedSection } from "@/components/settings/learned-section";
import { ProfileSection } from "@/components/settings/profile-section";
import { defaultProviderOffer } from "@/lib/ai/client";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { authPool } from "@/lib/db/pools";
import { learnedPreferences } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { getProfile } from "@/lib/server/profile";

export const metadata: Metadata = { title: "Einstellungen" };

async function invitations(): Promise<InvitationView[]> {
  const { rows } = await authPool().query(`SELECT id, note, expires_at AS "expiresAt",
    CASE WHEN used_at IS NOT NULL THEN 'used' WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires_at < now() THEN 'expired' ELSE 'open' END AS state
    FROM auth.invitation ORDER BY created_at DESC LIMIT 20`);
  return rows.map((r) => ({ ...r, expiresAt: r.expiresAt.toISOString() }));
}

export default async function SettingsPage() {
  const user = await requirePageUser();
  const { profile, learned, ai } = await runAsUser(user.id, async (tx) => ({
    profile: await getProfile(tx, user.id),
    learned: await tx.select({ key: learnedPreferences.key, weight: learnedPreferences.weight, evidence: learnedPreferences.evidence, muted: learnedPreferences.muted })
      .from(learnedPreferences).orderBy(desc(learnedPreferences.updatedAt)),
    ai: await readAiSettings(tx, user.id),
  }));
  return (
    <div className="mx-auto max-w-xl space-y-14 px-5 pb-28 pt-[max(0.5rem,env(safe-area-inset-top))] lg:pt-8">
      <h1>Einstellungen</h1>
      <ProfileSection profile={profile} />
      <LearnedSection learned={learned} />
      <AiSection settings={ai} offer={defaultProviderOffer()} />
      <AccountSection email={user.email} invitations={user.role === "operator" ? await invitations() : null} />
    </div>
  );
}
