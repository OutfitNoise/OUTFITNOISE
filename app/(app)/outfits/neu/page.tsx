import type { Metadata } from "next";
import { Builder } from "@/components/outfits/builder";
import { PageHeader } from "@/components/page-header";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { pieceView } from "@/lib/server/day-view";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const metadata: Metadata = { title: "Selbst zusammenstellen" };
export default async function NewOutfit({ searchParams }: { searchParams: Promise<{ teile?: string }> }) {
  const { id } = await requirePageUser();
  const garments = (await runAsUser(id, loadWardrobe)).map((g) => pieceView(g));
  const start = ((await searchParams).teile ?? "").split(",");
  return (
    <div className="page max-w-6xl">
      <PageHeader title="Selbst zusammenstellen" back="/outfits" backLabel="Outfits" />
      <Builder garments={garments} start={garments.filter((g) => start.includes(g.id)).map((g) => g.id)} />
    </div>
  );
}
