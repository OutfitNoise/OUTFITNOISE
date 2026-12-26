import Link from "next/link";
import { Critique, type RatingView } from "@/components/outfits/critique";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { readAiSettings } from "@/lib/ai/credentials";
import { canSearch } from "@/lib/ai/search-dialect";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { isOccasion, occasionLabel } from "@/lib/domain/day";
import { pieceView } from "@/lib/server/day-view";
import { getProfile, localDay } from "@/lib/server/profile";
import { listRatings, wornByRating } from "@/lib/server/ratings";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("critique");
export default async function CritiquePage() {
  const { id } = await requirePageUser();
  const t = await getT();
  const data = await runAsUser(id, async (tx) => {
    const items = await loadWardrobe(tx);
    const garments = new Map(items.map((g) => [g.id, pieceView(t, g)]));
    const worn = await wornByRating(tx);
    const ratings = (await listRatings(tx)).map((r): RatingView => {
      const result = r.result!;
      const used = [...result.changes.flatMap((c) => [c.outItemId, c.inItemId]), ...(result.alternative?.itemIds ?? []), ...(result.detections ?? []).map((d) => d.itemId)].filter((i) => i !== null);
      return {
        id: r.id, date: r.createdAt.toISOString(), occasion: isOccasion(r.occasion) ? occasionLabel(t, r.occasion) : r.occasion, note: r.note, result, feedback: r.feedback, worn: worn.get(r.id) ?? null,
        pieces: Object.fromEntries(used.flatMap((i) => (garments.has(i) ? [[i, garments.get(i)!]] : []))),
      };
    });
    const profile = await getProfile(tx, id);
    return { ratings, items, ai: await readAiSettings(tx, id), profile, today: localDay(profile.timezone) };
  });
  return (
    <div className="page max-w-2xl">
      <PageHeader title={t("metadata.critique")} back="/noise" backLabel={t("navigation.noise")} />
      {data.ai?.visionModel
        ? <Localized use={["outfits", "rating"]}><Critique today={data.today} canSearch={canSearch(data.ai)} chat={!!data.ai.textModel} owner={id} items={data.items} receiver={new URL(data.ai.baseUrl).host} keepPhoto={data.profile.storeRatingPhotos} ratings={data.ratings} /></Localized>
        : (
          <div className="mt-6">
            <p>{t("outfits.critique.needsAi")}</p>
            <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>{t("noise.setUp")}</Link>
          </div>
        )}
    </div>
  );
}
