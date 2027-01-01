"use client";
import { ArrowLeft, Pencil, RefreshCw, Sparkles, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteTripAction, keepBagAction, planTripAction } from "@/app/actions/trips";
import { PackingList } from "@/components/trips/packing-list";
import { TripForm } from "@/components/trips/trip-form";
import { Button, cn, Message, Sheet } from "@/components/ui";
import { DayCards, DaySheets } from "@/components/week/day-cards";
import { usePlan } from "@/components/week/use-plan";
import { useFormat, useT } from "@/i18n/client";
import { occasionLabel } from "@/lib/domain/day";
import type { TripView } from "@/lib/server/trip-view";
import type { WeekView } from "@/lib/server/week";

/** One journey: its looks and its packing list. Side by side on wide screens, one after the other choice on a phone. */
export function TripScreen({ initial, today }: { initial: WeekView & { trip: TripView }; today: string }) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const plan = usePlan(initial);
  const { view, busy, notice, ready, change } = plan;
  const trip = view.trip ?? initial.trip;
  const { days } = view;
  // Whoever has begun to tick things off wants to go on with it.
  const [shown, setShown] = useState<"looks" | "list">(trip.phase === "ahead" && trip.entries.some((e) => e.packed) ? "list" : "looks");
  const [sheet, setSheet] = useState<"edit" | "delete" | null>(null);
  const [leaving, leave] = useTransition();
  const [failed, setFailed] = useState(false);

  const isOver = trip.phase === "past";
  const open = days.filter((d) => d.state === "open").length;
  const undecided = !isOver && days.some((d) => d.state === "open" || d.state === "planned");
  const weather = isOver ? null : !trip.hasWeather ? t("trips.weather.none")
    : trip.lastYearFrom && (trip.lastYearFrom <= trip.firstDay ? t("trips.weather.lastYear") : t("trips.weather.partly", { day: format.shortMonthDay(trip.lastYearFrom) }));
  const pack = (what: string, again: boolean) => void change(what, () => planTripAction(trip.id, again));
  const remove = () => leave(async () => {
    const ok = await deleteTripAction(trip.id).then(() => true, () => false);
    setFailed(!ok);
    if (ok) router.replace("/spaeter");
  });

  return (
    <div data-ready={ready || undefined} className="page max-w-7xl lg:pt-10">
      <header>
        <Link href="/spaeter" className="-ml-1 mb-2 hidden min-h-11 items-center gap-2 pr-2 type-navigation text-action text-secondary hover:text-ink lg:inline-flex"><ArrowLeft aria-hidden className="size-5" />{t("navigation.later")}</Link>
        <p className="meta text-muted">{t("trips.dates", { first: format.shortDay(trip.firstDay), last: format.shortDay(trip.lastDay) })} · {t(`trips.when.${trip.phase}`, { days: days[0].ahead })}</p>
        <h1 className="break-words hyphens-auto">{trip.place}</h1>
        <p className="text-secondary">{t(`trips.bags.${trip.bag}`, { litres: format.number(trip.room) })} · {occasionLabel(t, trip.occasion)}{trip.washes && <> · {t("trips.form.washes")}</>}</p>
        {weather && <p className="mt-1 max-w-prose text-small text-muted">{weather}</p>}
        <div className="-ml-3 flex flex-wrap">
          {!isOver && <Button look="plain" size="small" disabled={busy !== null} onClick={() => setSheet("edit")}><Pencil aria-hidden className="size-4" />{t("common.change")}</Button>}
          <Button look="plain" size="small" disabled={busy !== null} onClick={() => setSheet("delete")}><Trash2 aria-hidden className="size-4" />{t("common.delete")}</Button>
        </div>
        {trip.isOutdated && (
          <div className="mt-3 max-w-prose border-y border-line-strong py-4">
            <p>{t("trips.news.text")}</p>
            <div className="mt-3 flex flex-wrap gap-3">
              <Button look="primary" busy={busy === "news"} disabled={busy !== null} onClick={() => pack("news", false)}>{t("trips.news.pack")}</Button>
              <Button busy={busy === "keep"} disabled={busy !== null} onClick={() => void change("keep", () => keepBagAction(trip.id))}>{t("trips.news.keep")}</Button>
            </div>
          </div>
        )}
        {undecided && (
          <div className="mt-3 flex flex-wrap gap-3">
            {open > 0 && <Button look="primary" size="tall" busy={busy === "plan"} disabled={busy !== null} onClick={() => pack("plan", false)}>{t("trips.fill")}</Button>}
            <Button size="tall" busy={busy === "again"} disabled={busy !== null} onClick={() => pack("again", true)}>{busy !== "again" && <RefreshCw aria-hidden className="size-4" />}{t("trips.again")}</Button>
            {view.byAi && <Button size="tall" busy={busy === "ai"} disabled={busy !== null} onClick={() => void plan.compose()}>{busy !== "ai" && <Sparkles aria-hidden className="size-4" />}{t("trips.ai.plan")}</Button>}
          </div>
        )}
        {undecided && view.byAi && <p className="mt-2 max-w-prose text-small text-muted">{t("trips.ai.text")}</p>}
        <div className="mt-3 min-h-6" aria-live="polite">{(busy === "plan" || busy === "again" || busy === "news" || busy === "ai") && <p className="text-small text-muted">{t(busy === "ai" ? "trips.ai.planning" : "trips.planning")}</p>}{notice && <Message tone={notice.error ? "error" : "ok"}>{notice.text}</Message>}</div>
      </header>

      <div role="group" aria-label={t("trips.view.label")} className="mt-1 flex flex-wrap overflow-clip rounded-button border border-control lg:hidden">
        {(["looks", "list"] as const).map((name) => (
          <button key={name} type="button" aria-pressed={shown === name} onClick={() => setShown(name)} className={cn("min-h-12 min-w-0 flex-1 basis-32 px-2 type-label text-action hyphens-auto wrap-anywhere transition-colors", shown === name && "bg-selected text-on-selected")}>{t(`trips.view.${name}`)}</button>
        ))}
      </div>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start lg:gap-x-10">
        <section className={cn("mt-5", shown !== "looks" && "max-lg:hidden")}>
          <h2 className="max-lg:sr-only">{t("trips.view.looks")}</h2>
          {!isOver && <p className="mt-1 max-w-prose text-small text-muted">{t("trips.looksText")}</p>}
          <DayCards plan={plan} className="mt-3 grid-cols-3 lg:mt-5" />
        </section>
        <section className={cn("mt-5", shown !== "list" && "max-lg:hidden")}>
          <h2 className="max-lg:sr-only">{t("trips.view.list")}</h2>
          <PackingList plan={plan} trip={trip} />
        </section>
      </div>

      <DaySheets plan={plan} />
      {sheet === "edit" && (
        <Sheet open onOpenChange={() => setSheet(null)} title={t("trips.form.edit")}>
          <TripForm today={today} trip={{ id: trip.id, hasBegun: trip.phase !== "ahead" }} onSaved={() => router.refresh()} initial={{
            place: { name: trip.place, latitude: trip.latitude, longitude: trip.longitude }, firstDay: trip.firstDay, lastDay: trip.lastDay, bag: trip.bag, washes: trip.washes, occasion: trip.occasion,
          }} />
        </Sheet>
      )}
      {sheet === "delete" && (
        <Sheet open onOpenChange={() => setSheet(null)} title={t("trips.form.delete")}>
          <p>{t("trips.form.deleteText")}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={() => setSheet(null)}>{t("common.keep")}</Button>
            <Button look="danger" busy={leaving} disabled={leaving} onClick={remove}>{t("trips.form.deleteFinal")}</Button>
          </div>
          <div aria-live="polite">{failed && <Message tone="error" className="mt-3">{t("common.offline.deleted")}</Message>}</div>
        </Sheet>
      )}
    </div>
  );
}
