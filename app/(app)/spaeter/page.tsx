import { LaterScreen } from "@/components/later/later-screen";
import { FirstItem } from "@/components/wardrobe/first-item";
import { Localized, titled } from "@/i18n/localized";
import { requirePageUser } from "@/lib/auth/session";
import { items } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { loadEvents } from "@/lib/server/events";
import { loadTripList } from "@/lib/server/trips";

export const generateMetadata = titled("later");

export default async function Later() {
  const { id } = await requirePageUser();
  const view = await runAsUser(id, async (tx) => ((await tx.$count(items)) > 0 ? { events: await loadEvents(tx, id), trips: (await loadTripList(tx, id)).trips } : null));
  // Without clothes there is nothing to pack and no look for an event.
  if (!view) return <FirstItem />;
  return <Localized use={["later", "events", "trips", "places", "today"]}><LaterScreen {...view} /></Localized>;
}
