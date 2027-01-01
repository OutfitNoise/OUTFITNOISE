"use client";
import { ArrowLeft, CalendarHeart, Check, ChevronDown, LayoutGrid, Luggage, RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { changePlanAction, loadDayAction, releaseItemAction, swapAction, undoSwapAction, undoWearAction, wearAction } from "@/app/actions/day";
import { askForLooks } from "@/components/ask-for-looks";
import { Collage, MiniCollage, pieceKey } from "@/components/today/collage";
import { DayNav } from "@/components/today/day-nav";
import { PiecePicker } from "@/components/today/piece-picker";
import { PlanSheet, type PlanDraft } from "@/components/today/plan-sheet";
import { SwapTray, type SwapIntent } from "@/components/today/swap-tray";
import { WhySheet } from "@/components/today/why-sheet";
import { Button, buttonStyle, cn, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { listOf } from "@/i18n/format";
import { occasionLabel } from "@/lib/domain/day";
import type { DayChoice } from "@/lib/server/day-context";
import type { DayView, LookView, PieceView } from "@/lib/server/day-view";

type Undo = { look: LookView; releaseId: string | null; text: string };
type Notice = { text: string; undo?: Undo; retry?: () => void; replace?: boolean; error?: boolean };
type Worn = { id: string; lookKey: string };

const inline = "relative link after:absolute after:-inset-x-2 after:-inset-y-2.5";
/** Stable, so that React calls it only when the button appears. */
const focusOnArrival = (element: HTMLElement | null) => element?.focus({ preventScroll: true });
const keyOf = (pieces: PieceView[]) => pieces.map((p) => p.id).sort().join("+");

/** The look that is stored for a later day. Today is different: there it counts what was worn. */
const keptKey = (day: DayChoice, looks: LookView[]) => (day === "today" ? null : looks.find((l) => l.role === "current")?.key ?? null);

/** `children`: what the person should know before they choose, below the title. */
export function DayScreen({ day, initial, name, children }: { day: DayChoice; initial: DayView; name: string; children?: ReactNode }) {
  const t = useT();
  const format = useFormat();
  const [view, setView] = useState(initial);
  const [looks, setLooks] = useState(initial.looks);
  const [index, setIndex] = useState(0);
  const [outerOff, setOuterOff] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  /** All looks next to each other instead of one. Null: not opened yet, so there is no focus to give back. */
  const [comparing, setComparing] = useState<boolean | null>(null);
  const [sheet, setSheet] = useState<"plan" | "why" | "pieces" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(initial.notice ? { text: initial.notice } : null);
  const [worn, setWorn] = useState<Worn | null>(initial.worn);
  const [saving, setSaving] = useState<"wear" | "plan" | "looks" | null>(null);
  /** The first looks of the AI are here, the others are still being written. */
  const [arriving, setArriving] = useState(false);
  /** Why the AI has no look for this day. */
  const [problem, setProblem] = useState<string | null>(null);
  const [kept, setKept] = useState(keptKey(day, initial.looks));
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
  // Every input gets a number. Only the answer to the newest one may touch the screen.
  const latest = useRef(0);
  const confirmed = useRef(initial.looks);
  /** The question to the AI whose answer may still touch the screen. */
  const asked = useRef<{ begun: boolean } | null>(null);
  const trigger = useRef<string | null>(null);

  const look = looks[index] as LookView | undefined;
  const piece = look?.pieces.find((p) => p.id === picked) ?? null;
  const offPart = look?.notes.outerOff[0];
  const isWorn = !!look && worn?.lookKey === look.key;
  const isKept = !!look && kept === look.key;
  /** Today and tomorrow have their own words, every other day goes by its name. */
  const near = day === "today" || day === "tomorrow" ? day : null;
  const weekday = format.weekday(view.day);
  /** An event can lie months ahead, and then a weekday says nothing. */
  const dayName = view.event ? format.shortMonthDay(view.day) : weekday;
  const back = view.event ? { href: "/termine", name: t("navigation.events") } : view.trip ? { href: `/reisen/${view.trip.id}`, name: view.trip.place } : { href: "/woche", name: t("today.week") };

  function show(next: DayView) {
    latest.current++;
    asked.current = null;
    setArriving(false);
    confirmed.current = next.looks;
    setView(next);
    setLooks(next.looks);
    setIndex(0);
    setOuterOff(false);
    setPicked(null);
    if (next.looks.length < 2) setComparing(false);
    setWorn(next.worn);
    setKept(keptKey(day, next.looks));
    setNotice(next.notice ? { text: next.notice } : null);
    setProblem(null);
  }
  const place = (list: LookView[], at: number, next: LookView) => list.map((l, i) => (i === at ? next : l));

  async function commit(target: LookView, pending: Notice | null, work: () => ReturnType<typeof swapAction>) {
    const ticket = ++latest.current;
    // Looks that are arriving may still join. An answer that has not begun would replace what the person just chose.
    if (!asked.current?.begun) asked.current = null;
    const at = index;
    setLooks((list) => place(list, at, target));
    setPicked(null);
    setKept(null);
    setNotice(pending);
    const answer = await work().catch(() => null);
    if (answer?.ok) confirmed.current = place(confirmed.current, at, answer.look);
    if (ticket !== latest.current) return;
    if (answer?.ok) {
      setLooks((list) => place(list, at, answer.look));
      setKept(keptKey(day, [answer.look]));
    } else if (answer) {
      setLooks(confirmed.current);
      setKept(keptKey(day, confirmed.current));
      setNotice({ text: answer.text, error: true });
    } else {
      setNotice({ text: t("today.offline.swap"), error: true, retry: () => void commit(target, pending, work), undo: pending?.undo });
    }
  }

  function swap({ preferred, notToday, acceptMore, target }: SwapIntent) {
    if (!look || !piece) return;
    const before = look;
    const draft: LookView = { ...look, key: keyOf(target), pieces: target, swaps: {}, role: "current", title: undefined, reason: undefined, missing: undefined };
    const names = listOf(t, target.filter((p) => !before.pieces.some((b) => b.id === p.id)).map((p) => p.label));
    const text = names ? notToday && !near ? t("today.later.swapped", { day: dayName, names }) : t(`today.swapped.${(notToday && near) || "now"}`, { names }) : t("today.swapped.without", { name: piece.label });
    void commit(draft, { text, undo: { look: before, releaseId: notToday ? piece.id : null, text: t("today.swapped.again", { name: piece.label }) } }, () =>
      swapAction({ choice: day, itemIds: before.pieces.map((p) => p.id), outId: piece.id, preferredId: preferred?.id, notToday, acceptMore }));
  }
  function undo(u: Undo) {
    void commit(u.look, { text: u.text }, () => undoSwapAction({ choice: day, itemIds: u.look.pieces.map((p) => p.id), releaseId: u.releaseId }));
  }

  async function wear() {
    if (!look || saving) return;
    const { key } = look;
    const ids = look.pieces.map((p) => p.id);
    setSaving("wear");
    if (day !== "today") {
      const answer = await undoSwapAction({ choice: day, itemIds: ids, releaseId: null }).catch(() => null);
      setSaving(null);
      if (answer?.ok) { setKept(key); setNotice(null); } else setNotice({ text: answer ? answer.text : t("today.offline.look"), error: true, retry: answer ? undefined : () => void wear() });
      return;
    }
    const answer = await wearAction(ids).catch(() => null);
    setSaving(null);
    if (answer?.ok) {
      setWorn({ id: answer.wearId, lookKey: answer.lookKey });
      setNotice(null);
    } else if (answer) setNotice({ text: answer.text, error: true, replace: !view.event });
    else setNotice({ text: t("today.offline.look"), error: true, retry: () => void wear() });
  }
  async function unwear() {
    if (!worn || saving) return;
    setSaving("wear");
    const ok = await undoWearAction(worn.id).then(() => true, () => false);
    setSaving(null);
    if (ok) { setWorn(null); setNotice({ text: t("today.entryUndone") }); } else setNotice({ text: t("today.offline.entry"), error: true });
  }
  async function reload(work: () => Promise<DayView>) {
    setSaving("plan");
    setSheet(null);
    const next = await work().catch(() => null);
    setSaving(null);
    if (next) show(next); else setNotice({ text: t("today.offline.unchanged"), error: true });
  }
  const release = (itemId: string) => void reload(async () => { await releaseItemAction(day, itemId); return loadDayAction(day); });
  const go = (step: number) => {
    if (looks.length < 2) return;
    setIndex((i) => (i + step + looks.length) % looks.length);
    setOuterOff(false);
    setPicked(null);
    setNotice(null);
  };
  /**
   * Asks the AI for the looks of this day. The server keeps them, so this happens once and not on every visit. The first look
   * appears as soon as it is written. The others join behind it and leave what the person does with it alone.
   */
  async function compose(again: boolean, signal?: AbortSignal) {
    const mine = { begun: false };
    asked.current = mine;
    const arrived = new Set<string>();
    const join = (...more: LookView[]) => {
      const fresh = more.filter((l) => !arrived.has(l.key));
      fresh.forEach((l) => arrived.add(l.key));
      const add = (list: LookView[]) => [...list, ...fresh.filter((l) => !list.some((other) => other.key === l.key))];
      confirmed.current = add(confirmed.current);
      setLooks(add);
    };
    const answer = await askForLooks<LookView, DayView>({ day, again }, (next) => {
      if (signal?.aborted || asked.current !== mine) return;
      if (!mine.begun) {
        mine.begun = true;
        confirmed.current = [];
        setLooks([]);
        setIndex(0);
        setOuterOff(false);
        setPicked(null);
        setSaving(null);
        setNotice(view.notice && !again ? { text: view.notice } : null);
        setArriving(true);
      }
      join(next);
    }, signal);
    // Whoever changed the plan or swapped a piece before the first look does not want this answer any more.
    if (signal?.aborted || asked.current !== mine) return;
    if (!mine.begun || answer?.done?.ask) {
      if (answer?.done) show({ ...answer.done, notice: answer.done.notice ?? view.notice });
      else if (again) setNotice({ text: answer?.error ?? t("today.offline.unchanged"), error: true });
      else setProblem(answer?.error ?? t("common.offline.server"));
      return;
    }
    asked.current = null;
    setArriving(false);
    if (!answer?.done) return;
    join(...answer.done.looks);
    setView(answer.done);
    if (arrived.size < 2) setComparing(false);
    // Somebody may have put a look on while the others were still arriving.
    setWorn((before) => answer.done!.worn ?? before);
  }
  const composeOnce = useEffectEvent((signal: AbortSignal) => void compose(false, signal));
  useEffect(() => {
    if (!view.ask || problem) return;
    const abort = new AbortController();
    composeOnce(abort.signal);
    return () => abort.abort();
  }, [view, problem]);
  async function composeAgain() {
    setSaving("looks");
    await compose(true);
    setSaving(null);
  }

  const titleOf = (l: LookView) => (l.role !== "current" && l.title) || t(`today.role.${l.role}`);
  const again = view.byAi && (
    <Button look="plain" size="small" busy={saving === "looks" || arriving} disabled={saving !== null || arriving} onClick={() => void composeAgain()}>{saving !== "looks" && !arriving && <RefreshCw aria-hidden className="size-4" />}{t(arriving ? "today.ai.arriving" : saving === "looks" ? "today.ai.composing" : "today.ai.again")}</Button>
  );
  /** On the phone the other looks lie below the fold. A small count beside the text says that they exist and opens them all. */
  const compare = (short: boolean) => looks.length > 1 && (
    <Button look="plain" size="small" className={short ? "float-right -mt-1.5 -mr-3 ml-1 lg:hidden" : "max-lg:hidden"} ref={comparing === false ? focusOnArrival : undefined} onClick={() => { setPicked(null); setComparing(true); window.scrollTo({ top: 0 }); }}>
      <LayoutGrid aria-hidden className="size-4" />{short && `${index + 1}/${looks.length}`}<span className={cn(short && "sr-only")}>{t("today.compare.open")}</span>
    </Button>
  );

  return (
    <div data-ready={ready || undefined} className="mx-auto w-full max-w-7xl px-4 pt-3 md:px-6 lg:mx-0 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-10 lg:px-10 lg:pt-10">
      <header className="lg:col-span-2">
        <p className="meta truncate text-muted">{format.shortDay(view.day)} · {t("today.hello", { name })}</p>
        <DayNav current={near} later={{ title: view.event ?? weekday, back }} />
        {near && view.event && <p><Link href="/termine" className="link inline-flex min-h-11 items-center gap-2"><CalendarHeart aria-hidden className="size-4 shrink-0" />{view.event}</Link></p>}
        {(near || view.event) && view.trip && <p><Link href={`/reisen/${view.trip.id}`} className="link inline-flex min-h-11 items-center gap-2"><Luggage aria-hidden className="size-4 shrink-0" />{t("today.trip", { place: view.trip.place })}</Link></p>}
        {view.weatherLine
          ? <p className="text-secondary">{view.weatherLine}</p>
          : <button type="button" onClick={() => setSheet("plan")} className="-my-2.5 min-h-11 text-left link">{t("today.askWeather")}</button>}
        {children}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <button type="button" onClick={() => setSheet("plan")} aria-label={view.eveningOccasion ? t("today.occasionEvening", { occasion: occasionLabel(t, view.occasion), evening: occasionLabel(t, view.eveningOccasion) }) : t("today.occasion", { occasion: occasionLabel(t, view.occasion) })} className="-ml-1 min-h-11 px-1 text-left leading-5 active:opacity-60">
            <span className="flex items-center gap-1 type-label text-action">{occasionLabel(t, view.occasion)}<ChevronDown aria-hidden className="size-4 shrink-0" /></span>
            {view.eveningOccasion && <span className="block text-small text-muted">{t("today.then", { occasion: occasionLabel(t, view.eveningOccasion) })}</span>}
          </button>
          {look && offPart && !comparing && (
            <div role="group" aria-label={t("today.timeOfDay")} className="flex overflow-clip rounded-button border border-control">
              {[false, true].map((off) => (
                <button key={String(off)} type="button" aria-pressed={outerOff === off} onClick={() => { setOuterOff(off); setNotice(null); }} className={cn("min-h-11 px-[12px] type-label text-action transition-colors min-[24rem]:px-[16px]", outerOff === off && "bg-selected text-on-selected")}>{t(`today.parts.${off ? offPart : "morning"}`)}</button>
              ))}
            </div>
          )}
        </div>
      </header>

      <p className="sr-only" role="status">{arriving && t("today.ai.arriving")}</p>
      {view.ask && !look ? (
        <section className="mt-2 lg:col-span-2 lg:mt-4">
          {problem ? (
            <div className="mt-8 max-w-md">
              <h2>{t("today.ai.failed")}</h2>
              <Message tone="error" className="mt-3">{problem}</Message>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button look="primary" size="tall" onClick={() => setProblem(null)}>{t("today.ai.retry")}</Button>
                <Button size="tall" busy={saving === "plan"} onClick={() => void reload(() => loadDayAction(day, true))}>{t("today.ai.without")}</Button>
              </div>
            </div>
          ) : (
            <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-10">
              <div aria-hidden className="h-[clamp(17rem,calc(100svh-29rem),44rem)] rounded-image bg-tile opacity-60 motion-safe:animate-pulse lg:h-[min(44rem,calc(100dvh-14rem))]" />
              <div className="mt-3">
                <p role="status">{notice && <>{notice.text} </>}{t("today.ai.composing")}</p>
                <p className="text-small text-muted">{t("today.ai.patience")}</p>
              </div>
            </div>
          )}
        </section>
      ) : !look ? (
        <section className="mt-10 max-w-md lg:col-span-2">
          <h2>{t("today.missing")}</h2>
          <p className="mt-3">{view.conflict?.text}</p>
          {view.conflict?.fix && (view.conflict.fix.kind === "add"
            ? <Link href="/schrank?neu=1" className={buttonStyle({ look: "primary", size: "tall", className: "mt-6" })}>{view.conflict.fix.button}</Link>
            : (
              <Button look="primary" size="tall" className="mt-6" busy={saving === "plan"} onClick={() => {
                const fix = view.conflict!.fix!;
                if (fix.kind === "release") release(fix.itemId); else void reload(() => changePlanAction(day, { pinnedItemId: null }));
              }}>{view.conflict.fix.button}</Button>
            ))}
          {notice && <Message tone="error" className="mt-4">{notice.text}</Message>}
        </section>
      ) : comparing ? (
        <section aria-label={t("today.suggestions")} className="mt-2 lg:col-span-2 lg:mt-4">
          <div className="-ml-3 flex flex-wrap items-center">
            <Button look="plain" size="small" ref={focusOnArrival} onClick={() => setComparing(false)}><ArrowLeft aria-hidden className="size-4" />{t("today.compare.back")}</Button>
            {again}
          </div>
          {notice && <Message tone={notice.error ? "error" : "ok"} className="mt-2">{notice.text}</Message>}
          <ul className={cn("mt-3 grid grid-cols-2 gap-x-3 gap-y-6 md:gap-x-5", looks.length === 3 ? "lg:grid-cols-3" : looks.length > 3 && "xl:grid-cols-4")}>
            {looks.map((l, i) => (
              <li key={l.key}>
                <button type="button" aria-pressed={i === index} onClick={() => { go(i - index); setComparing(false); window.scrollTo({ top: 0 }); }} className="block w-full text-left active:opacity-60">
                  <span className={cn("block aspect-4/5 rounded-image bg-tile shadow-image p-2 md:p-4", i === index && "ring-3 ring-primary")}><MiniCollage pieces={l.pieces} className="h-full w-full" /></span>
                  <span className="mt-2 block hyphens-auto break-words text-sub font-medium">{titleOf(l)}</span>
                  <span className="sr-only">{l.pieces.map((p) => p.label).join(", ")}</span>
                  {l.reason && <span className="mt-1 line-clamp-6 block hyphens-auto break-words text-small text-secondary md:line-clamp-none">{l.reason}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <>
          <Collage
            className="mt-2 h-[clamp(17rem,calc(100svh-29rem),44rem)] lg:mt-4 lg:h-[min(44rem,calc(100dvh-14rem))]"
            pieces={look.pieces} outerOff={outerOff} pinnedId={view.pinned?.id ?? null} selectedId={picked} onSwipe={go}
            onPick={(p) => { trigger.current = pieceKey(p, look.pieces); setPicked(p.id); }}
          />
          <div className="lg:mt-4 lg:flex lg:flex-col">
            <div className="mt-3 min-h-12">
              {look.missing && (
                <ul className="mb-2 space-y-1">
                  {look.missing.map((m) => <li key={m.itemId} className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="min-w-0 text-warn"><TriangleAlert aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />{m.text}</span>{m.button && <Button size="small" disabled={saving !== null} onClick={() => release(m.itemId)}>{m.button}</Button>}</li>)}
                </ul>
              )}
              {compare(true)}
              <p className="contents">
                {!notice && (outerOff && offPart ? <>{t("today.jacketOff")} </> : look.reason ? (
                  <>
                    {look.title && <span className="block text-sub font-medium">{look.title}</span>}
                    <span className="line-clamp-3 lg:line-clamp-none">{look.reason}</span>
                    {look.notes.hint && <span className="mt-1 block text-small text-muted">{look.notes.hint}</span>}
                  </>
                ) : <>{look.notes.hint ?? (!look.missing && t("today.allFree"))} </>)}
                <span role="status" aria-live="polite" className={cn(notice?.error && "text-error")}>
                  {notice && <>{notice.error && <TriangleAlert aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />}{notice.text} </>}
                </span>
                {notice?.undo && <><button type="button" onClick={() => undo(notice.undo!)} className={cn(inline, "mr-3 font-medium")}>{t("today.undo")}</button>{" "}</>}
                {notice?.replace && <button type="button" onClick={() => void reload(() => loadDayAction(day))} className={cn(inline, "font-medium")}>{t("today.viewReplacement")}</button>}
                {notice?.retry && saving === null && <button type="button" onClick={notice.retry} className={cn(inline, "font-medium")}>{t("today.saveAgain")}</button>}
                {!notice?.retry && !notice?.replace && <button type="button" onClick={() => setSheet("why")} className={inline}>{t("today.why")}</button>}
              </p>
            </div>

            {(looks.length > 1 || arriving) && (
              <div role="group" aria-label={t("today.suggestions")} className={cn("mt-3 grid items-start gap-3", looks.length > 3 ? "grid-cols-4 lg:grid-cols-2" : "grid-cols-3")}>
                {looks.map((l, i) => (
                  <button key={i} type="button" aria-pressed={i === index} onClick={() => go(i - index)} className="min-w-0 text-center text-small active:opacity-60">
                    <span className={cn("block rounded-image bg-tile shadow-image p-1.5", i === index && "ring-3 ring-primary")}><MiniCollage pieces={l.pieces} className={cn("mx-auto h-18 w-full", looks.length > 3 ? "lg:h-40" : "lg:h-28")} /></span>
                    <span className={cn("mt-1 block hyphens-auto break-words", i === index ? "text-ink" : "text-muted")}>{titleOf(l)}</span>
                  </button>
                ))}
                {arriving && looks.length < 3 && <span aria-hidden className="h-21 rounded-image bg-tile opacity-60 motion-safe:animate-pulse lg:h-31" />}
              </div>
            )}
            <div className="mt-2 -ml-3 flex flex-wrap">
              {compare(false)}
              {again}
            </div>
            {view.limit && <p className="mt-3 text-small text-muted">{view.limit}</p>}

            <div className="fixed inset-x-0 bottom-[calc(var(--dock)+env(safe-area-inset-bottom))] z-20 border-t border-line bg-background px-4 py-2 flat:border-t-0 md:px-6 lg:border-t-0 flat:static flat:px-0 lg:static lg:mt-6 lg:px-0">
              <div className="mx-auto flex max-w-xl flex-wrap gap-2 min-[22rem]:gap-x-3">
                {isWorn || isKept ? (
                  <>
                    <p role="status" className="flex min-h-13 min-w-32 flex-1 items-center gap-2 leading-5 font-medium text-ok"><Check aria-hidden className="size-5 shrink-0" />{isWorn ? t("today.wornToday") : view.event ? t("today.event.kept") : near ? t("today.keptTomorrow") : t("today.later.kept", { day: weekday })}</p>
                    {isWorn ? <Button size="tall" busy={saving === "wear"} onClick={unwear}>{t("today.correct")}</Button> : <Button size="tall" onClick={() => setSheet("pieces")}>{t("today.swapPiece")}</Button>}
                  </>
                ) : (
                  <>
                    <Button size="tall" onClick={() => setSheet("pieces")}>{t("today.swapPiece")}</Button>
                    <Button size="tall" look="primary" className="grow" busy={saving === "wear"} onClick={wear}>{day === "today" ? t("today.wear") : view.event ? t("today.event.keep") : near ? t("today.keep") : t("today.later.keep", { day: weekday })}</Button>
                  </>
                )}
              </div>
            </div>
          </div>

          <SwapTray look={look} piece={piece} pinned={view.pinned?.id === picked} refuse={near ? t(near === "today" ? "today.swap.notToday" : "today.swap.notTomorrow") : t("today.later.not", { day: dayName })} onClose={() => setPicked(null)} onSwap={swap}
            restoreFocus={() => document.querySelector<HTMLElement>(`[data-piece="${trigger.current}"] button`)?.focus({ preventScroll: true })} />
          <PiecePicker pieces={look.pieces} pinnedId={view.pinned?.id ?? null} open={sheet === "pieces"} onOpenChange={(o) => setSheet(o ? "pieces" : null)} onPick={(p) => { trigger.current = pieceKey(p, look.pieces); setSheet(null); setPicked(p.id); }} />
          {sheet === "why" && <WhySheet view={view} look={look} open onOpenChange={() => setSheet(null)} />}
        </>
      )}
      {sheet === "plan" && <PlanSheet view={view} open onOpenChange={() => setSheet(null)} onSave={(draft: PlanDraft) => void reload(() => changePlanAction(day, draft))} />}
    </div>
  );
}
