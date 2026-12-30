"use client";
import { ArrowLeftRight, CalendarCheck, CalendarDays, Check, ChevronDown, CircleDashed, RefreshCw, Sparkles, TriangleAlert, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { clearDayAction, planWeekAction, saveUsualWeekAction, setPurposeAction, swapDaysAction } from "@/app/actions/week";
import { askForLooks } from "@/components/ask-for-looks";
import { MiniCollage } from "@/components/today/collage";
import { DayNav } from "@/components/today/day-nav";
import { Button, Choice, cn, Field, Input, Message, Select, Sheet } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { OCCASION_IDS, occasionLabel, type OccasionId } from "@/lib/domain/day";
import type { WeekPart } from "@/lib/server/ai-week";
import type { DayState, WeekAnswer, WeekDay, WeekView } from "@/lib/server/week";

const SIGNS: Record<DayState, LucideIcon> = { open: CircleDashed, planned: CalendarDays, fixed: Check, worn: CalendarCheck };
/** The same addresses as everywhere: today and tomorrow have their own. */
const hrefOf = (day: string, ahead: number) => (ahead === 0 ? "/" : ahead === 1 ? "/?tag=morgen" : `/?tag=${day}`);

export function WeekScreen({ initial }: { initial: WeekView }) {
  const t = useT();
  const format = useFormat();
  const [view, setView] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  /** The days that still wait for the AI. */
  const [waiting, setWaiting] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  const [asking, setAsking] = useState<WeekDay | null>(null);
  const [usualOpen, setUsualOpen] = useState(false);
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);

  /** One change at a time. The answer is always the week as it is now, also when the change was refused. */
  async function change(what: string, work: () => Promise<WeekAnswer>) {
    if (busy) return;
    setBusy(what);
    setSwapping(null);
    setAsking(null);
    setUsualOpen(false);
    setNotice(null);
    const answer = await work().catch(() => null);
    setBusy(null);
    if (!answer) return setNotice({ text: t("today.offline.unchanged"), error: true });
    setView(answer.view);
    setNotice(answer.text ? { text: answer.text, error: !answer.ok } : null);
  }

  /** One question for all days the person has not decided. Each look appears as soon as it is written, the server has the last word. */
  async function composeWeek() {
    if (busy) return;
    const before = view;
    setBusy("ai");
    setNotice(null);
    setWaiting(before.days.filter((d) => d.state === "open" || d.state === "planned").map((d) => d.day));
    const answer = await askForLooks<WeekPart, WeekAnswer>({ week: true }, ({ day, pieces, title }) => {
      setWaiting((list) => list.filter((d) => d !== day));
      setView((v) => ({ ...v, days: v.days.map((d) => (d.day === day ? { ...d, pieces, title, state: "planned", problem: null, repeats: null } : d)) }));
    });
    setBusy(null);
    setWaiting([]);
    setView(answer?.done?.view ?? before);
    setNotice(answer?.done ? { text: answer.done.text ?? "", error: !answer.done.ok } : { text: answer?.error ?? t("week.ai.lost"), error: true });
  }

  const { days } = view;
  const open = days.filter((d) => d.state === "open").length;
  const planned = days.some((d) => d.state === "planned");
  const from = days.find((d) => d.day === swapping);

  return (
    <div data-ready={ready || undefined} className="page max-w-7xl lg:pt-10">
      <header>
        <p className="meta truncate text-muted">{format.shortMonthDay(days[0].day)} – {format.shortMonthDay(days[days.length - 1].day)}</p>
        <DayNav current="week" />
        {open === days.length && <p className="max-w-prose text-secondary">{t("week.intro")}</p>}
        {!view.located && <p className="text-small text-muted">{t("week.noPlace")} <Link href="/einstellungen" className="link inline-flex py-1">{t("week.setPlace")}</Link></p>}
        <div className="mt-4 flex flex-wrap gap-3">
          {open > 0 && <Button look="primary" size="tall" busy={busy === "plan"} disabled={busy !== null} onClick={() => void change("plan", () => planWeekAction(false))}>{t(open === days.length ? "week.plan" : "week.fill")}</Button>}
          {planned && <Button size="tall" busy={busy === "again"} disabled={busy !== null} onClick={() => void change("again", () => planWeekAction(true))}>{busy !== "again" && <RefreshCw aria-hidden className="size-4" />}{t("week.again")}</Button>}
          {view.byAi && (open > 0 || planned) && <Button size="tall" busy={busy === "ai"} disabled={busy !== null} onClick={() => void composeWeek()}>{busy !== "ai" && <Sparkles aria-hidden className="size-4" />}{t("week.ai.plan")}</Button>}
        </div>
        {view.byAi && (open > 0 || planned) && <p className="mt-2 max-w-prose text-small text-muted">{t("week.ai.text")}</p>}
        <div className="mt-3 min-h-6" aria-live="polite">{(busy === "plan" || busy === "again" || busy === "ai") && <p className="text-small text-muted">{t(busy === "ai" ? "week.ai.planning" : "week.planning")}</p>}{notice && <Message tone={notice.error ? "error" : "ok"}>{notice.text}</Message>}</div>
      </header>

      <ul aria-busy={busy !== null} className="mt-2 lg:mt-4 grid-cols-4 gap-x-5 gap-y-10 lg:grid">
        {days.map((day, ahead) => (
          <DayCard key={day.day} day={day} href={hrefOf(day.day, ahead)} busy={busy !== null} working={busy === day.day || waiting.includes(day.day)}
            onPurpose={() => setAsking(day)} onSwap={() => setSwapping(day.day)} onClear={() => void change(day.day, () => clearDayAction(day.day))} />
        ))}
        <li className="border-t border-line pt-5 lg:pt-3">
          <h2 className="text-sub">{t("week.usual.title")}</h2>
          {view.hasUsual
            ? <dl className="mt-3 text-small">{view.usual.map((occasion, i) => <div key={i} className="flex flex-wrap gap-x-4"><dt className="w-24 text-muted">{format.weekday(`2024-01-0${i + 1}`)}</dt><dd>{occasionLabel(t, occasion)}</dd></div>)}</dl>
            : <p className="mt-2 text-small text-secondary">{t("week.usual.text")}</p>}
          <Button size="small" className="mt-4" disabled={busy !== null} busy={busy === "usual"} onClick={() => setUsualOpen(true)}>{t(view.hasUsual ? "week.usual.change" : "week.usual.set")}</Button>
        </li>
      </ul>

      {from && (
        <Sheet open onOpenChange={() => setSwapping(null)} title={t("week.swapWith.title")} description={t("week.swapWith.text", { day: format.weekday(from.day) })}>
          <ul>
            {days.filter((d) => d !== from && d.state !== "worn").map((d) => (
              <li key={d.day}>
                <button type="button" onClick={() => void change(from.day, () => swapDaysAction(from.day, d.day))} className="flex w-full items-center gap-4 border-b border-line py-3 text-left hover:bg-hover active:bg-active">
                  <Picture day={d} className="h-20 w-16 shrink-0" />
                  <span className="min-w-0"><span className="block type-name text-sub">{format.weekday(d.day)}</span><span className="block text-small text-muted">{format.shortMonthDay(d.day)} · {occasionLabel(t, d.occasion)}{d.pieces.length === 0 && <> · {t("week.empty")}</>}</span></span>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {asking && (
        <PurposeSheet day={asking} onClose={() => setAsking(null)} onSave={(purpose) => {
          const { day } = asking;
          // The choice stays visible while the server looks for a look.
          setView((v) => ({ ...v, days: v.days.map((d) => (d.day === day ? { ...d, ...purpose } : d)) }));
          void change(day, () => setPurposeAction(day, purpose));
        }} />
      )}
      {usualOpen && <UsualSheet view={view} onClose={() => setUsualOpen(false)} onSave={(occasions) => void change("usual", () => saveUsualWeekAction(occasions))} />}
    </div>
  );
}

const Picture = ({ day, className }: { day: WeekDay; className?: string }) => (day.pieces.length > 0
  ? <span className={cn("block rounded-image bg-tile p-1.5 shadow-image", className)}><MiniCollage pieces={day.pieces} className="h-full w-full" /></span>
  : <span aria-hidden className={cn("grid place-items-center rounded-image border border-control text-muted", className)}><CircleDashed className="size-6" /></span>);

function DayCard({ day, href, busy, working, onPurpose, onSwap, onClear }: {
  day: WeekDay; href: string; busy: boolean; working: boolean; onPurpose: () => void; onSwap: () => void; onClear: () => void;
}) {
  const t = useT();
  const format = useFormat();
  const weekday = format.weekday(day.day);
  const Sign = SIGNS[day.state];
  const changeable = day.pieces.length > 0 && day.state !== "worn";
  return (
    <li aria-busy={working || undefined} className="flex flex-wrap gap-x-4 gap-y-2 border-t border-line py-4 lg:block lg:border-t-0 lg:py-0">
      <Link href={href} tabIndex={-1} aria-hidden className={cn("block w-[min(7rem,32vw)] self-start active:opacity-60 lg:w-full", working && "motion-safe:animate-pulse")}>
        <Picture day={day} className="aspect-4/5 w-full lg:p-4" />
      </Link>
      {/* With very large text the words move below the picture. */}
      <div className="min-w-0 flex-1 basis-40 lg:pt-3">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="text-sub"><Link href={href} className="inline-flex py-1 active:opacity-60">{weekday}</Link></h2>
          <span className="text-small text-muted">{format.shortMonthDay(day.day)}</span>
        </div>
        {day.weatherLine && <p className="text-small text-secondary">{day.weatherLine}{day.mayChange && <span className="text-muted"> · {t("week.mayChange")}</span>}</p>}
        {/* Not "disabled": the focus comes back here when the sheet closes, and the change is still on its way then. */}
        <button type="button" aria-haspopup="dialog" aria-label={t("week.occasion", { day: weekday, occasion: occasionLabel(t, day.occasion) })} aria-disabled={busy || undefined} onClick={() => { if (!busy) onPurpose(); }} className={cn("-ml-1 flex min-h-11 items-center gap-1 px-1 text-left type-label text-action active:opacity-60", busy && "opacity-60")}>
          {occasionLabel(t, day.occasion)}<ChevronDown aria-hidden className="size-4 shrink-0" />
        </button>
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

function UsualSheet({ view, onClose, onSave }: { view: WeekView; onClose: () => void; onSave: (occasions: OccasionId[]) => void }) {
  const t = useT();
  const format = useFormat();
  const [usual, setUsual] = useState(view.usual);
  return (
    <Sheet open onOpenChange={onClose} title={t("week.usual.title")} description={t("week.usual.text")}
      footer={(
        <div className="flex flex-wrap gap-3">
          {view.hasUsual && <Button size="tall" onClick={() => onSave([])}>{t("week.usual.remove")}</Button>}
          <Button look="primary" size="tall" className="grow" onClick={() => onSave(usual)}>{t("week.usual.save")}</Button>
        </div>
      )}>
      <div className="grid gap-4 md:grid-cols-2">
        {usual.map((occasion, i) => (
          <Field key={i} label={format.weekday(`2024-01-0${i + 1}`)}>
            <Select value={occasion} onChange={(e) => setUsual(usual.map((o, at) => (at === i ? (e.target.value as OccasionId) : o)))}>
              {OCCASION_IDS.map((id) => <option key={id} value={id}>{occasionLabel(t, id)}</option>)}
            </Select>
          </Field>
        ))}
      </div>
    </Sheet>
  );
}
