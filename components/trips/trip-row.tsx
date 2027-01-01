"use client";
import { ArrowRight, Luggage } from "lucide-react";
import Link from "next/link";
import { useFormat, useT } from "@/i18n/client";
import { daysBetween } from "@/lib/domain/day";
import type { TripSummary } from "@/lib/server/trips";

/** A journey in the list of what is ahead. The bag stands where an event shows its look. */
export function TripRow({ trip }: { trip: TripSummary }) {
  const t = useT();
  const format = useFormat();
  const isOver = trip.phase === "past";
  return (
    <li>
      <Link href={`/reisen/${trip.id}`} className="group flex gap-4 border-b border-line py-4 hover:bg-hover active:bg-active">
        <span aria-hidden className={`grid h-28 w-22 shrink-0 place-items-center rounded-image border border-control text-secondary ${isOver ? "opacity-60" : ""}`}><Luggage className="size-8 stroke-rest" /></span>
        <span className="min-w-0 flex-1">
          <h3 className="break-words hyphens-auto type-name text-sub">{trip.place}</h3>
          <span className="block text-small text-secondary">{t("trips.dates", { first: format.shortDay(trip.firstDay), last: format.shortDay(trip.lastDay) })}</span>
          <span className="block text-small text-muted">{t("trips.length", { count: daysBetween(trip.firstDay, trip.lastDay) + 1 })}{!isOver && <> · {t(`trips.when.${trip.phase}`, { days: trip.inDays })}</>}</span>
          {!isOver && trip.entries > 0 && <span className="mt-1 block text-small text-secondary">{t("trips.ticked", { done: trip.packed, total: trip.entries })}</span>}
        </span>
        <ArrowRight aria-hidden className="mr-1 size-5 self-center shrink-0 text-muted transition-transform group-hover:[translate:0.25rem] group-hover:text-ink" />
      </Link>
    </li>
  );
}
