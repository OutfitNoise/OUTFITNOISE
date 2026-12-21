import type { Metadata } from "next";
import { WardrobeScreen } from "@/components/wardrobe/wardrobe-screen";
import { readAiSettings } from "@/lib/ai/credentials";
import { canEditPictures, canSearch } from "@/lib/ai/search-dialect";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const metadata: Metadata = { title: "Closet" };
export default async function Wardrobe() {
  const { id } = await requirePageUser();
  const { items, ai } = await runAsUser(id, async (tx) => ({ items: await loadWardrobe(tx), ai: await readAiSettings(tx, id) }));
  return <WardrobeScreen owner={id} items={items} receiver={ai?.visionModel ? new URL(ai.baseUrl).host : null} canSearch={canSearch(ai)} canEdit={canEditPictures(ai)} />;
}
