"use client";
import { CalendarHeart, Luggage, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { ActionRow } from "@/components/action-row";
import { EventForm } from "@/components/events/event-form";
import { EventRow, type Events } from "@/components/events/event-list";
import { DayNav } from "@/components/today/day-nav";
import { newDraft, TripForm } from "@/components/trips/trip-form";
import { TripRow } from "@/components/trips/trip-row";
import { Button, Sheet } from "@/components/ui";
import { setAddress, useQuery } from "@/components/use-query";
import { useT } from "@/i18n/client";
import { addressOf, daysBetween } from "@/lib/domain/day";
import type { TripSummary } from "@/lib/server/trips";

const HERE = "/spaeter";

/** Everything beyond the week: trips and events in one list, the next one first. The forms live in the address, so the add menu can open them and the back gesture closes them. */
export function LaterScreen({ events: { upcoming, past, today }, trips }: { events: Events; trips: TripSummary[] }) {
  const t = useT();
  const router = useRouter();
  const sheet = useQuery().get("neu");
  const pushed = useRef(false);
  useEffect(() => { if (!sheet) pushed.current = false; }, [sheet]);
  const open = (what: "termin" | "reise") => { pushed.current = true; setAddress("push", `${HERE}?neu=${what}`); };
  const close = () => { if (pushed.current) window.history.back(); else setAddress("replace", HERE); };

  const isOver = (trip: TripSummary) => trip.phase === "past";
  const tripRow = (trip: TripSummary) => <TripRow key={trip.id} trip={trip} />;
  const eventRow = (event: Events["past"][number]) => <EventRow key={event.day} event={event} today={today} />;
  // A trip comes before the event on its first day.
  const coming = [...trips.filter((trip) => !isOver(trip)).map((trip) => ({ day: trip.firstDay, row: tripRow(trip) })), ...upcoming.map((event) => ({ day: event.day, row: eventRow(event) }))].sort((a, b) => a.day.localeCompare(b.day));
  const over = [...trips.filter(isOver).map((trip) => ({ day: trip.lastDay, row: tripRow(trip) })), ...past.map((event) => ({ day: event.day, row: eventRow(event) }))].sort((a, b) => b.day.localeCompare(a.day));

  return (
    <div className="page max-w-7xl lg:pt-10">
      <header>
        <p className="meta truncate text-muted">{t("later.about")}</p>
        <DayNav current="ahead" />
        {coming.length + over.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-3">
            <Button size="tall" onClick={() => open("termin")}><Plus aria-hidden className="size-5" />{t("events.new")}</Button>
            <Button size="tall" onClick={() => open("reise")}><Plus aria-hidden className="size-5" />{t("trips.new")}</Button>
          </div>
        )}
      </header>
      {coming.length === 0 && <p className="mt-6 max-w-prose text-secondary">{t("later.empty")}</p>}
      {coming.length + over.length === 0 && (
        <div className="mt-6 max-w-3xl border-t border-line">
          <ActionRow href={`${HERE}?neu=termin`} Icon={CalendarHeart} title={t("navigation.addSheet.event")} text={t("navigation.addSheet.eventText")} />
          <ActionRow href={`${HERE}?neu=reise`} Icon={Luggage} title={t("navigation.addSheet.trip")} text={t("navigation.addSheet.tripText")} />
        </div>
      )}
      {coming.length > 0 && <ul className="mt-6 max-w-3xl border-t border-line">{coming.map((entry) => entry.row)}</ul>}
      {over.length > 0 && <section className="mt-8"><h2>{t("later.past")}</h2><ul className="mt-2 max-w-3xl border-t border-line">{over.map((entry) => entry.row)}</ul></section>}
      {/* The page that comes next takes the place of the form, so the way back does not lead to the form again. */}
      <Sheet open={sheet === "termin"} onOpenChange={(o) => !o && close()} title={t("events.form.title")} description={t("events.intro")}>
        <EventForm today={today} onSaved={(day) => router.replace(addressOf(day, daysBetween(today, day))!)} />
      </Sheet>
      <Sheet open={sheet === "reise"} onOpenChange={(o) => !o && close()} title={t("trips.form.title")} description={t("trips.intro")}>
        <TripForm initial={newDraft(today)} today={today} onSaved={(id) => router.replace(`/reisen/${id}`)} />
      </Sheet>
    </div>
  );
}
