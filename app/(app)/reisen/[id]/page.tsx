import { notFound } from "next/navigation";
import { z } from "zod";
import { TripScreen } from "@/components/trips/trip-screen";
import { Localized, titled } from "@/i18n/localized";
import { requirePageUser } from "@/lib/auth/session";
import { addDays } from "@/lib/domain/day";
import { loadTripPage } from "@/lib/server/trips";

export const generateMetadata = titled("trips");

export default async function TripPage({ params }: { params: Promise<{ id: string }> }) {
  const { id: userId } = await requirePageUser();
  const { success, data: id } = z.uuid().safeParse((await params).id);
  const view = success ? await loadTripPage(userId, id) : null;
  if (!view?.trip) notFound();
  const { trip, days: [first] } = view;
  return (
    <Localized use={["today", "week", "trips", "places"]}>
      <TripScreen key={trip.version} initial={{ ...view, trip }} today={addDays(first.day, -first.ahead)} />
    </Localized>
  );
}
