import type { Metadata } from "next";
import Link from "next/link";
import { Critique, type RatingView } from "@/components/outfits/critique";
import { PageHeader } from "@/components/page-header";
import { buttonStyle } from "@/components/style";
import { readAiSettings } from "@/lib/ai/credentials";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { OCCASIONS, isOccasion } from "@/lib/domain/day";
import { pieceView } from "@/lib/server/day-view";
import { getProfile } from "@/lib/server/profile";
import { listRatings } from "@/lib/server/ratings";
import { loadWardrobe } from "@/lib/server/wardrobe";
import type { RatingResult } from "@/lib/ai/schemas";

export const metadata: Metadata = { title: "Outfit-Foto beurteilen" };
export default async function CritiquePage() {
  const { id } = await requirePageUser();
  const data = await runAsUser(id, async (tx) => {
    const garments = new Map((await loadWardrobe(tx)).map((g) => [g.id, pieceView(g)]));
    const ratings = (await listRatings(tx)).map((r): RatingView => {
      const result = r.result as RatingResult;
      const used = result.changes.flatMap((c) => [c.outItemId, c.inItemId]).filter((i): i is string => !!i);
      return {
        id: r.id, date: r.createdAt.toISOString(), occasion: isOccasion(r.occasion) ? OCCASIONS[r.occasion].label : r.occasion, result,
        pieces: Object.fromEntries(used.flatMap((i) => (garments.has(i) ? [[i, garments.get(i)!]] : []))),
      };
    });
    return { ratings, ai: await readAiSettings(tx, id), profile: await getProfile(tx, id) };
  });
  return (
    <div className="mx-auto max-w-xl px-5 pb-28 pt-[max(0.5rem,env(safe-area-inset-top))] lg:pt-8">
      <PageHeader title="Outfit-Foto beurteilen" back="/outfits" backLabel="Outfits" />
      {data.ai?.visionModel
        ? <Critique receiver={new URL(data.ai.baseUrl).host} keepPhoto={data.profile.storeRatingPhotos} ratings={data.ratings} />
        : (
          <div className="mt-6">
            <p>Dafür braucht Garderobe einen KI-Anbieter, der Bilder versteht. Du wählst ihn selbst und gibst deinen eigenen Zugang an.</p>
            <Link href="/einstellungen#ki" className={buttonStyle({ look: "primary", size: "tall", className: "mt-5" })}>KI-Anbieter einrichten</Link>
          </div>
        )}
    </div>
  );
}
