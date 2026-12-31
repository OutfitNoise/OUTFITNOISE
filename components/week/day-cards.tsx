"use client";
import { ArrowLeftRight, CalendarCheck, CalendarDays, CalendarX, Check, ChevronDown, CircleDashed, Luggage, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { MiniCollage } from "@/components/today/collage";
import { Button, Choice, cn, Field, Input, Sheet } from "@/components/ui";
import type { Plan } from "@/components/week/use-plan";
import { useFormat, useT } from "@/i18n/client";
import { OCCASION_IDS, occasionLabel } from "@/lib/domain/day";
import type { DayState, WeekDay } from "@/lib/server/week";

const SIGNS: Record<DayState, LucideIcon> = { open: CircleDashed, planned: CalendarDays, fixed: Check, worn: CalendarCheck, past: CalendarX };
/** The same addresses as everywhere: today and tomorrow have their own. A day that is over has none. */
const hrefOf = ({ day, ahead }: WeekDay) => (ahead < 0 ? null : ahead === 0 ? "/" : ahead === 1 ? "/?tag=morgen" : `/?tag=${day}`);

/** All days with their looks. `children` stands behind the last one. */
export function DayCards({ plan, className, children }: { plan: Plan; className?: string; children?: ReactNode }) {
  const { view, busy, waiting } = plan;
  return (
    <ul aria-busy={busy !== null} className={cn("gap-x-5 gap-y-10 lg:grid", className)}>
      {view.days.map((day) => (
        <DayCard key={day.day} day={day} busy={busy !== null} working={busy === day.day || waiting.includes(day.day)} onTrip={!!view.trip}
          onPurpose={() => plan.setAsking(day)} onSwap={() => plan.setSwapping(day.day)} onClear={() => plan.clear(day.day)} />
      ))}
      {children}
    </ul>
  );
}

/** The two questions about a day that open above the page. */
export function DaySheets({ plan }: { plan: Plan }) {
  const t = useT();
  const format = useFormat();
  const { view: { days }, swapping, asking } = plan;
  const from = days.find((d) => d.day === swapping);
  return (
    <>
      {from && (
        <Sheet open onOpenChange={() => plan.setSwapping(null)} title={t("week.swapWith.title")} description={t("week.swapWith.text", { day: format.weekday(from.day) })}>
          <ul>
            {days.filter((d) => d !== from && d.state !== "worn" && d.state !== "past").map((d) => (
              <li key={d.day}>
                <button type="button" onClick={() => plan.swap(from.day, d.day)} className="flex w-full items-center gap-4 border-b border-line py-3 text-left hover:bg-hover active:bg-active">
                  <Picture day={d} className="h-20 w-16 shrink-0" />
                  <span className="min-w-0"><span className="block type-name text-sub">{format.weekday(d.day)}</span><span className="block text-small text-muted">{format.shortMonthDay(d.day)} · {occasionLabel(t, d.occasion)}{d.pieces.length === 0 && <> · {t("week.empty")}</>}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {asking && <PurposeSheet day={asking} onClose={() => plan.setAsking(null)} onSave={(purpose) => plan.decide(asking.day, purpose)} />}
    </>
  );
}

const Picture = ({ day, className }: { day: WeekDay; className?: string }) => (day.pieces.length > 0
  ? <span className={cn("block rounded-image bg-tile p-1.5 shadow-image", className)}><MiniCollage pieces={day.pieces} className="h-full w-full" /></span>
  : <span aria-hidden className={cn("grid place-items-center rounded-image border border-control text-muted", className)}><CircleDashed className="size-6" /></span>);

function DayCard({ day, busy, working, onTrip, onPurpose, onSwap, onClear }: {
  day: WeekDay; busy: boolean; working: boolean; /** The page is about the journey, so the card need not name it. */ onTrip: boolean; onPurpose: () => void; onSwap: () => void; onClear: () => void;
}) {
  const t = useT();
  const format = useFormat();
  const weekday = format.weekday(day.day);
  const Sign = SIGNS[day.state];
  const href = hrefOf(day);
  const isOver = day.state === "past";
  const changeable = day.pieces.length > 0 && day.state !== "worn" && !isOver;
  const picture = <Picture day={day} className="aspect-4/5 w-full lg:p-4" />;
  const frame = "block w-[min(7rem,32vw)] self-start lg:w-full";
  return (
    <li aria-busy={working || undefined} className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line py-4 lg:block lg:border-t-0 lg:py-0">
      {href ? <Link href={href} tabIndex={-1} aria-hidden className={cn(frame, "active:opacity-60", working && "motion-safe:animate-pulse")}>{picture}</Link> : <span aria-hidden className={cn(frame, isOver && "opacity-60")}>{picture}</span>}
      {/* With very large text the words move below the picture. */}
      <div className="min-w-0 flex-1 basis-40 lg:pt-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="text-sub">{href ? <Link href={href} className="inline-flex py-1 active:opacity-60">{weekday}</Link> : <span className="inline-flex py-1">{weekday}</span>}</h2>
          <span className="text-small text-muted">{format.shortMonthDay(day.day)}</span>
        </div>
        {day.weatherLine && <p className="text-small text-secondary">{day.weatherLine}{day.mayChange && <span className="text-muted"> · {t("week.mayChange")}</span>}</p>}
        {day.trip && !onTrip && <p className="text-small"><Link href={`/reisen/${day.trip.id}`} className="link inline-flex items-center gap-1.5 py-1"><Luggage aria-hidden className="size-4 shrink-0" />{day.trip.place}</Link></p>}
        {/* Not "disabled": the focus comes back here when the sheet closes, and the change is still on its way then. */}
        {isOver ? <p className="text-small">{occasionLabel(t, day.occasion)}</p> : <button type="button" aria-haspopup="dialog" aria-label={t("week.occasion", { day: weekday, occasion: occasionLabel(t, day.occasion) })} aria-disabled={busy || undefined} onClick={() => { if (!busy) onPurpose(); }} className={cn("-ml-1 flex min-h-11 items-center gap-1 px-1 text-left type-label text-action active:opacity-60", busy && "opacity-60")}>
          {occasionLabel(t, day.occasion)}<ChevronDown aria-hidden className="size-4 shrink-0" />
        </button>}
        {day.eveningOccasion && <p className="text-small text-muted">{t("week.then", { occasion: occasionLabel(t, day.eveningOccasion) })}</p>}
        {day.note && <p className="mb-1 line-clamp-2 text-small text-muted">{day.note}</p>}
        <p className={cn("flex items-center gap-1.5 text-small", day.state === "open" ? "text-muted" : "text-secondary")}><Sign aria-hidden className="size-4 shrink-0" />{t(`week.state.${day.state}`)}{day.title && <span className="truncate"> · {day.title}</span>}</p>
        {day.repeats && <p className="mt-1 text-small text-muted">{day.repeats}</p>}
        {day.problem && <p className="mt-1 text-small text-warn"><TriangleAlert aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />{day.problem}</p>}
        <p className="sr-only">{day.pieces.map((p) => p.label).join(", ") || t("week.empty")}</p>
        {changeable && (
          <div className="-ml-3 flex flex-wrap">
            <Button look="plain" size="small" disabled={busy} onClick={onSwap}><ArrowLeftRight aria-hidden className="size-4" />{t("week.swap")}<span className="sr-only"> {weekday}</span></Button>
            <Button look="plain" size="small" disabled={busy} onClick={onClear}>{t("week.clear")}<span className="sr-only"> {weekday}</span></Button>
          </div>
        )}
      </div>
    </li>
  );
}

/** The occasion decides for the rules of the app. Own words say what no list knows; only the AI can read them. */
function PurposeSheet({ day, onClose, onSave }: { day: WeekDay; onClose: () => void; onSave: (purpose: Pick<WeekDay, "occasion" | "note">) => void }) {
  const t = useT();
  const format = useFormat();
  const [occasion, setOccasion] = useState(day.occasion);
  const [note, setNote] = useState(day.note);
  return (
    <Sheet open onOpenChange={onClose} title={t("today.plan.title")} description={format.longDay(day.day)}
      footer={<Button look="primary" size="tall" className="w-full" onClick={() => (occasion === day.occasion && note.trim() === day.note ? onClose() : onSave({ occasion, note: note.trim() }))}>{t("common.save")}</Button>}>
      <div className="space-y-6">
        <Choice legend={t("today.plan.occasion")} options={OCCASION_IDS.map((value) => ({ value, label: occasionLabel(t, value) }))} value={occasion} onChange={setOccasion} />
        <Field label={t("today.plan.note")} hint={t("today.plan.noteHint")}><Input value={note} maxLength={200} placeholder={t("week.noteExample")} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
    </Sheet>
  );
}
