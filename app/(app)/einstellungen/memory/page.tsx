import { desc, eq } from "drizzle-orm";
import { PageHeader } from "@/components/page-header";
import { Memory } from "@/components/settings/memory";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { learnedPreferences, memories, sightings } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { describeLearned } from "@/lib/domain/learned";
import { getProfile, localDay } from "@/lib/server/profile";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("memory");

export default async function MemoryPage() {
  const { id } = await requirePageUser();
  const t = await getT();
  const data = await runAsUser(id, async (tx) => {
    const profile = await getProfile(tx, id);
    const names = new Map((await loadWardrobe(tx)).map((g) => [g.id, garmentLabel(t, g)]));
    return {
      today: localDay(profile.timezone), learning: profile.learningEnabled,
      entries: await tx.select({ id: memories.id, text: memories.text, validUntil: memories.validUntil, muted: memories.muted, confirmed: memories.confirmed }).from(memories).orderBy(desc(memories.createdAt)),
      learned: (await tx.select({
        key: learnedPreferences.key, weight: learnedPreferences.weight, evidence: learnedPreferences.evidence, confirmed: learnedPreferences.confirmed, muted: learnedPreferences.muted,
      }).from(learnedPreferences).orderBy(desc(learnedPreferences.updatedAt)))
        .flatMap((l) => { const text = describeLearned(t, l, (itemId) => names.get(itemId)); return text ? [{ ...l, text }] : []; }),
      ignored: (await tx.select({ id: sightings.id, facts: sightings.facts }).from(sightings).where(eq(sightings.verdict, "ignore")).orderBy(desc(sightings.createdAt)))
        .map(({ id, facts }) => ({ id, label: garmentLabel(t, { ...facts, name: "" }) })),
    };
  });
  return (
    <div className="page max-w-2xl">
      <PageHeader title={t("settings.memory.title")} back="/einstellungen" backLabel={t("navigation.settings")} />
      <p className="mt-3 max-w-prose text-secondary">{t("settings.memory.intro")}</p>
      <Localized use={["settings"]}><Memory {...data} /></Localized>
    </div>
  );
}
