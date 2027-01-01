import { redirect } from "next/navigation";
import { ReserveLook } from "@/components/events/event-list";
import { PageHeader } from "@/components/page-header";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { pieceView } from "@/lib/server/day-view";
import { loadEvents } from "@/lib/server/events";
import { loadWardrobe } from "@/lib/server/wardrobe";

export const generateMetadata = titled("events");

/** `teile`: the pieces of a look somebody wants to reserve for an event. */
export default async function ChooseEvent({ searchParams }: { searchParams: Promise<{ teile?: string | string[] }> }) {
  const { id } = await requirePageUser();
  const t = await getT();
  const { wardrobe, events } = await runAsUser(id, async (tx) => ({ wardrobe: await loadWardrobe(tx), events: await loadEvents(tx, id) }));
  const wanted = String((await searchParams).teile ?? "").split(",");
  const look = wardrobe.filter((g) => wanted.includes(g.id)).map((g) => pieceView(t, g));
  if (look.length === 0) redirect("/spaeter");
  return (
    <div className="page max-w-7xl lg:pt-10">
      <PageHeader title={t("events.choose.title")} back="/outfits" backLabel={t("navigation.outfits")} />
      <Localized use={["events", "today"]}><ReserveLook look={look} upcoming={events.upcoming} today={events.today} /></Localized>
    </div>
  );
}
