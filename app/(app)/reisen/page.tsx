import { PageHeader } from "@/components/page-header";
import { TripList } from "@/components/trips/trip-list";
import { FirstItem } from "@/components/wardrobe/first-item";
import { Localized, titled } from "@/i18n/localized";
import { getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { items } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { loadTripList } from "@/lib/server/trips";

export const generateMetadata = titled("trips");

export default async function Trips() {
  const { id } = await requirePageUser();
  const { list, itemCount } = await runAsUser(id, async (tx) => ({ itemCount: await tx.$count(items), list: await loadTripList(tx, id) }));
  // Without clothes there is nothing to pack.
  if (itemCount === 0) return <FirstItem />;
  const t = await getT();
  return (
    <div className="page max-w-7xl lg:pt-10">
      <PageHeader title={t("navigation.trips")} back="/woche" backLabel={t("navigation.week")} />
      <Localized use={["trips", "places"]}><TripList {...list} /></Localized>
    </div>
  );
}
