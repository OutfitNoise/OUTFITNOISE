import { EventList, ReserveLook } from "@/components/events/event-list";
import { PageHeader } from "@/components/page-header";
import { FirstItem } from "@/components/wardrobe/first-item";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { pieceView } from "@/lib/server/day-view";
import { loadEvents } from "@/lib/server/events";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("events");

/** `teile`: the pieces of a look somebody wants to reserve for an event. */
export default async function Events({ searchParams }: { searchParams: Promise<{ teile?: string | string[] }> }) {
  const { id } = await requirePageUser();
  const t = await getT();
  const { wardrobe, events } = await runAsUser(id, async (tx) => ({ wardrobe: await loadWardrobe(tx), events: await loadEvents(tx, id) }));
  // Without clothes there is no look for an event.
  if (wardrobe.length === 0) return <FirstItem />;
  const wanted = String((await searchParams).teile ?? "").split(",");
  const look = wardrobe.filter((g) => wanted.includes(g.id)).map((g) => pieceView(t, g));
  return (
    <div className="page max-w-7xl lg:pt-10">
      <PageHeader title={t(look.length > 0 ? "events.choose.title" : "navigation.events")} back={look.length > 0 ? "/outfits" : "/woche"} backLabel={t(look.length > 0 ? "navigation.outfits" : "navigation.week")} />
      <Localized use={["events", "today"]}>{look.length > 0 ? <ReserveLook look={look} upcoming={events.upcoming} today={events.today} /> : <EventList {...events} />}</Localized>
    </div>
  );
}
