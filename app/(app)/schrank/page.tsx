import { WardrobeScreen } from "@/components/wardrobe/wardrobe-screen";
import { Localized, titled } from "@/i18n/localized";
import { readAiSettings } from "@/lib/ai/credentials";
import { canEditPictures, canSearch } from "@/lib/ai/search-dialect";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { reservedPieces } from "@/lib/server/events";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("wardrobe");
export default async function Wardrobe() {
  const { id } = await requirePageUser();
  const { items, ai, reserved } = await runAsUser(id, async (tx) => ({ items: await loadWardrobe(tx), ai: await readAiSettings(tx, id), reserved: await reservedPieces(tx, id) }));
  return <Localized use={["aiErrors", "metadata"]}><WardrobeScreen owner={id} items={items} reserved={reserved} receiver={ai?.visionModel ? new URL(ai.baseUrl).host : null} canSearch={canSearch(ai)} canEdit={canEditPictures(ai)} /></Localized>;
}
