import type { Metadata } from "next";
import { desc } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Memory } from "@/components/settings/memory";
import { requirePageUser } from "@/lib/auth/session";
import { learnedPreferences, memories } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { getProfile, localDay } from "@/lib/server/profile";

export const metadata: Metadata = { title: "Noise AI Memory" };

export default async function MemoryPage() {
  const { id } = await requirePageUser();
  const data = await runAsUser(id, async (tx) => {
    const profile = await getProfile(tx, id);
    return {
      today: localDay(profile.timezone), learning: profile.learningEnabled,
      entries: await tx.select({ id: memories.id, text: memories.text, validUntil: memories.validUntil, muted: memories.muted }).from(memories).orderBy(desc(memories.createdAt)),
      learned: await tx.select({
        key: learnedPreferences.key, weight: learnedPreferences.weight, evidence: learnedPreferences.evidence, confirmed: learnedPreferences.confirmed, muted: learnedPreferences.muted,
      }).from(learnedPreferences).orderBy(desc(learnedPreferences.updatedAt)),
    };
  });
  return (
    <div className="page max-w-2xl">
      <PageHeader title="Noise AI Memory" back="/einstellungen" backLabel="Einstellungen" />
      <p className="mt-3 max-w-prose text-secondary">Was du hier festhältst, bekommt dein KI-Anbieter mit, wenn Noise AI dir eine zusätzliche Idee macht. Das KI-Modell selbst lernt davon nichts.</p>
      <Memory {...data} />
    </div>
  );
}
