"use client";
import { ArrowRight, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { newDraft, TripForm } from "@/components/trips/trip-form";
import { Button, Sheet } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { daysBetween } from "@/lib/domain/day";
import type { TripSummary } from "@/lib/server/trips";

/** All journeys. Without one, the page is the form for the first. */
export function TripList({ trips, today }: { trips: TripSummary[]; today: string }) {
  const t = useT();
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const form = <TripForm initial={newDraft(today)} today={today} onSaved={(id) => router.push(`/reisen/${id}`)} />;
  if (trips.length === 0) return <><p className="mt-3 max-w-prose text-secondary">{t("trips.intro")}</p><div className="mt-8">{form}</div></>;
  const groups = [trips.filter((trip) => trip.phase !== "past"), trips.filter((trip) => trip.phase === "past")] as const;
  return (
    <>
      <Button look="primary" size="tall" className="mt-4" onClick={() => setAdding(true)}><Plus aria-hidden className="size-5" />{t("trips.new")}</Button>
      {groups.map((group, i) => group.length > 0 && (
        <section key={i} className="mt-8">
          {i === 1 && <h2>{t("trips.past")}</h2>}
          <ul className="mt-2 max-w-3xl border-t border-line">{group.map((trip) => <TripRow key={trip.id} trip={trip} />)}</ul>
        </section>
      ))}
      <Sheet open={adding} onOpenChange={setAdding} title={t("trips.form.title")} description={t("trips.intro")}>{form}</Sheet>
    </>
  );
}

function TripRow({ trip }: { trip: TripSummary }) {
  const t = useT();
  const format = useFormat();
  return (
    <li>
      <Link href={`/reisen/${trip.id}`} className="group flex min-h-16 items-center gap-4 border-b border-line py-3 hover:bg-hover active:bg-active">
        <span className="min-w-0 flex-1">
          <span className="block break-words hyphens-auto type-name text-sub">{trip.place}</span>
          <span className="block text-small text-secondary">{t("trips.dates", { first: format.shortDay(trip.firstDay), last: format.shortDay(trip.lastDay) })} · {t("trips.length", { count: daysBetween(trip.firstDay, trip.lastDay) + 1 })}</span>
          {trip.phase !== "past" && <span className="block text-small text-muted">{t(`trips.when.${trip.phase}`, { days: trip.inDays })} · {t("trips.ticked", { done: trip.packed, total: trip.entries })}</span>}
        </span>
        <ArrowRight aria-hidden className="mr-1 size-5 shrink-0 text-muted transition-transform group-hover:[translate:0.25rem] group-hover:text-ink" />
      </Link>
    </li>
  );
}
