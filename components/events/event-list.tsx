"use client";
import { Check, CircleDashed, Pencil, Plus, Trash2, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteEventAction, reserveLookAction } from "@/app/actions/events";
import { EventForm } from "@/components/events/event-form";
import { Button, Message, Sheet } from "@/components/ui";
import { LookPicture } from "@/components/week/look-picture";
import { useFormat, useT } from "@/i18n/client";
import { addressOf, daysBetween, occasionLabel } from "@/lib/domain/day";
import type { PieceView } from "@/lib/server/day-view";
import type { EventSummary } from "@/lib/server/events";

type Events = { upcoming: EventSummary[]; past: EventSummary[]; today: string };

/** All events. Without one, the page is the form for the first. */
export function EventList({ upcoming, past, today }: Events) {
  const t = useT();
  const router = useRouter();
  const [sheet, setSheet] = useState<{ what: "edit" | "delete"; event: EventSummary } | "new" | null>(null);
  const [leaving, leave] = useTransition();
  const [failed, setFailed] = useState(false);
  const close = () => { setSheet(null); setFailed(false); };
  const open = (day: string) => router.push(addressOf(day, daysBetween(today, day))!);
  const remove = (day: string) => leave(async () => {
    const ok = await deleteEventAction(day).then(() => true, () => false);
    if (!ok) return setFailed(true);
    close();
    router.refresh();
  });
  if (upcoming.length + past.length === 0) return <><p className="mt-3 max-w-prose text-secondary">{t("events.intro")}</p><div className="mt-8"><EventForm today={today} onSaved={open} /></div></>;
  const row = (event: EventSummary) => <EventRow key={event.day} event={event} onEdit={() => setSheet({ what: "edit", event })} onDelete={() => setSheet({ what: "delete", event })} />;
  return (
    <>
      <Button look="primary" size="tall" className="mt-4" onClick={() => setSheet("new")}><Plus aria-hidden className="size-5" />{t("events.new")}</Button>
      {upcoming.length > 0 && <ul className="mt-6 max-w-3xl border-t border-line">{upcoming.map(row)}</ul>}
      {past.length > 0 && <section className="mt-8"><h2>{t("events.past")}</h2><ul className="mt-2 max-w-3xl border-t border-line">{past.map(row)}</ul></section>}
      <Sheet open={sheet === "new"} onOpenChange={close} title={t("events.form.title")} description={t("events.intro")}><EventForm today={today} onSaved={open} /></Sheet>
      {sheet && sheet !== "new" && (sheet.what === "edit" ? (
        <Sheet open onOpenChange={close} title={t("events.form.edit")}>
          <EventForm today={today} from={sheet.event.day} onSaved={() => { close(); router.refresh(); }}
            initial={{ event: sheet.event.event, day: sheet.event.day, occasion: sheet.event.occasion, eveningOccasion: sheet.event.eveningOccasion, note: sheet.event.note }} />
        </Sheet>
      ) : (
        <Sheet open onOpenChange={close} title={t("events.form.delete")}>
          <p>{t("events.form.deleteText", { event: sheet.event.event })}</p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={close}>{t("common.keep")}</Button>
            <Button look="danger" busy={leaving} disabled={leaving} onClick={() => remove(sheet.event.day)}>{t("events.form.deleteFinal")}</Button>
          </div>
          <div aria-live="polite">{failed && <Message tone="error" className="mt-3">{t("common.offline.deleted")}</Message>}</div>
        </Sheet>
      ))}
    </>
  );
}

function EventRow({ event, onEdit, onDelete }: { event: EventSummary; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  const format = useFormat();
  const href = addressOf(event.day, event.ahead);
  const isChosen = event.pieces.length > 0;
  const Sign = isChosen ? Check : CircleDashed;
  const picture = <LookPicture pieces={event.pieces} className="h-28 w-22" />;
  return (
    <li className="flex flex-wrap gap-x-4 gap-y-2 border-b border-line py-4">
      {href ? <Link href={href} tabIndex={-1} aria-hidden className="shrink-0 self-start active:opacity-60">{picture}</Link> : <span aria-hidden className="shrink-0 self-start opacity-60">{picture}</span>}
      <div className="min-w-0 flex-1 basis-44">
        <h3 className="break-words hyphens-auto type-name text-sub">{href ? <Link href={href} className="inline-block max-w-full py-1 active:opacity-60">{event.event}</Link> : event.event}</h3>
        <p className="text-small text-secondary">{href ? <>{format.shortDay(event.day)} · {t("events.when", { days: event.ahead })}</> : format.fullDay(event.day)}</p>
        <Purpose event={event} />
        {href && <p className="mt-1 flex items-center gap-1.5 text-small text-secondary"><Sign aria-hidden className="size-4 shrink-0" />{t(`events.state.${isChosen ? "chosen" : "open"}`)}</p>}
        {isChosen && <p className="sr-only">{event.pieces.map((p) => p.label).join(", ")}</p>}
        {event.missing.length > 0 && <p className="mt-1 text-small text-warn"><TriangleAlert aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />{event.missing.join(" ")}</p>}
        <div className="-ml-3 flex flex-wrap">
          {href && <Button look="plain" size="small" onClick={onEdit}><Pencil aria-hidden className="size-4" />{t("common.change")}<span className="sr-only"> {event.event}</span></Button>}
          <Button look="plain" size="small" onClick={onDelete}><Trash2 aria-hidden className="size-4" />{t("common.delete")}<span className="sr-only"> {event.event}</span></Button>
        </div>
      </div>
    </li>
  );
}
function Purpose({ event: { occasion, eveningOccasion, note } }: { event: EventSummary }) {
  const t = useT();
  return (
    <>
      <p className="text-small text-muted">{occasionLabel(t, occasion)}{eveningOccasion && <>, {t("events.then", { occasion: occasionLabel(t, eveningOccasion) })}</>}</p>
      {note && <p className="line-clamp-2 text-small text-muted">{note}</p>}
    </>
  );
}

/** Somebody comes with a look and says which event it is for. */
export function ReserveLook({ look, upcoming, today }: { look: PieceView[] } & Pick<Events, "upcoming" | "today">) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const [busy, reserve] = useTransition();
  const [error, setError] = useState("");
  const itemIds = look.map((p) => p.id);
  const open = (day: string) => router.push(addressOf(day, daysBetween(today, day))!);
  const choose = (day: string) => reserve(async () => {
    setError("");
    const answer = await reserveLookAction(day, itemIds).catch(() => null);
    if (answer?.ok) open(day); else setError(answer?.text ?? t("common.offline.unchanged"));
  });
  return (
    <>
      <LookPicture pieces={look} className="mt-4 h-44 w-36 max-w-full" />
      <p className="mt-2 max-w-prose text-small text-muted">{look.map((p) => p.label).join(", ")}</p>
      {upcoming.length > 0 && (
        <section className="mt-8">
          <h2>{t("events.choose.existing")}</h2>
          <div aria-live="polite">{error && <Message tone="error" className="mt-2">{error}</Message>}</div>
          <ul className="mt-2 max-w-3xl border-t border-line">
            {upcoming.map((event) => (
              <li key={event.day} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b border-line py-4">
                <div className="min-w-0 flex-1 basis-44">
                  <h3 className="break-words hyphens-auto type-name text-sub">{event.event}</h3>
                  <p className="text-small text-secondary">{format.shortDay(event.day)} · {t("events.when", { days: event.ahead })}</p>
                  <Purpose event={event} />
                  {event.pieces.length > 0 && <p className="mt-1 text-small text-warn">{t("events.choose.replaces")}</p>}
                </div>
                <Button disabled={busy} onClick={() => choose(event.day)}>{t("events.choose.reserve")}<span className="sr-only"> {event.event}</span></Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-8">
        <h2>{t(upcoming.length > 0 ? "events.choose.new" : "events.new")}</h2>
        <div className="mt-4"><EventForm today={today} itemIds={itemIds} onSaved={open} /></div>
      </section>
    </>
  );
}
