import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Memory } from "@/components/settings/memory";
import { requirePageUser } from "@/lib/auth/session";
import { learnedPreferences, memories, sightings } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { describeLearned } from "@/lib/domain/learned";
import { getProfile, localDay } from "@/lib/server/profile";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const metadata: Metadata = { title: "Noise AI Memory" };

export default async function MemoryPage() {
  const { id } = await requirePageUser();
  const data = await runAsUser(id, async (tx) => {
    const profile = await getProfile(tx, id);
    const names = new Map((await loadWardrobe(tx)).map((g) => [g.id, garmentLabel(g)]));
    return {
      today: localDay(profile.timezone), learning: profile.learningEnabled,
      entries: await tx.select({ id: memories.id, text: memories.text, validUntil: memories.validUntil, muted: memories.muted, confirmed: memories.confirmed }).from(memories).orderBy(desc(memories.createdAt)),
      learned: (await tx.select({
        key: learnedPreferences.key, weight: learnedPreferences.weight, evidence: learnedPreferences.evidence, confirmed: learnedPreferences.confirmed, muted: learnedPreferences.muted,
      }).from(learnedPreferences).orderBy(desc(learnedPreferences.updatedAt)))
        .flatMap((l) => { const text = describeLearned(l, (itemId) => names.get(itemId)); return text ? [{ ...l, text }] : []; }),
      ignored: (await tx.select({ id: sightings.id, facts: sightings.facts }).from(sightings).where(eq(sightings.verdict, "ignore")).orderBy(desc(sightings.createdAt)))
        .map(({ id, facts }) => ({ id, label: garmentLabel({ ...facts, name: "" }) })),
    };
  });
  return (
    <div className="page max-w-2xl">
      <PageHeader title="Noise AI Memory" back="/einstellungen" backLabel="Einstellungen" />
      <p className="mt-3 max-w-prose text-secondary">Was du hier festhältst, bekommt dein KI-Anbieter mit, wenn Noise AI mit dir spricht, dein Outfit beurteilt oder dir eine zusätzliche Idee macht. Das KI-Modell selbst lernt davon nichts.</p>
      <Memory {...data} />
    </div>
  );
}
