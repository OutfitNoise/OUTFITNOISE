import type { Metadata } from "next";
import Link from "next/link";
import { Critique, type RatingView } from "@/components/outfits/critique";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { readAiSettings } from "@/lib/ai/credentials";
import { canSearch } from "@/lib/ai/search-dialect";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { OCCASIONS, isOccasion } from "@/lib/domain/day";
import { pieceView } from "@/lib/server/day-view";
import { getProfile } from "@/lib/server/profile";
import { listRatings } from "@/lib/server/ratings";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const metadata: Metadata = { title: "Outfit-Foto beurteilen" };
export default async function CritiquePage() {
  const { id } = await requirePageUser();
  const data = await runAsUser(id, async (tx) => {
    const items = await loadWardrobe(tx);
    const garments = new Map(items.map((g) => [g.id, pieceView(g)]));
    const ratings = (await listRatings(tx)).map((r): RatingView => {
      const result = r.result!;
      const used = [...result.changes.flatMap((c) => [c.outItemId, c.inItemId]), ...(result.alternative?.itemIds ?? []), ...(result.detections ?? []).map((d) => d.itemId)].filter((i) => i !== null);
      return {
        id: r.id, date: r.createdAt.toISOString(), occasion: isOccasion(r.occasion) ? OCCASIONS[r.occasion].label : r.occasion, result, feedback: r.feedback,
        pieces: Object.fromEntries(used.flatMap((i) => (garments.has(i) ? [[i, garments.get(i)!]] : []))),
      };
    });
    return { ratings, items, ai: await readAiSettings(tx, id), profile: await getProfile(tx, id) };
  });
  return (
    <div className="page max-w-2xl">
      <PageHeader title="Outfit-Foto beurteilen" back="/noise" backLabel="Noise AI" />
      {data.ai?.visionModel
        ? <Critique canSearch={canSearch(data.ai)} chat={!!data.ai.textModel} owner={id} items={data.items} receiver={new URL(data.ai.baseUrl).host} keepPhoto={data.profile.storeRatingPhotos} ratings={data.ratings} />
        : (
          <div className="mt-6">
            <p>Dafür braucht OUTFITNOISE einen KI-Anbieter, der Bilder versteht. Du wählst ihn selbst und gibst deinen eigenen Zugang an.</p>
            <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>KI-Anbieter einrichten</Link>
          </div>
        )}
    </div>
  );
}
