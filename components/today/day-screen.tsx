"use client";
import { Check, ChevronDown, RefreshCw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from "react";
import { changePlanAction, loadDayAction, releaseItemAction, swapAction, undoSwapAction, undoWearAction, wearAction } from "@/app/actions/day";
import { Collage, MiniCollage, pieceKey } from "@/components/today/collage";
import { PiecePicker } from "@/components/today/piece-picker";
import { PlanSheet, type PlanDraft } from "@/components/today/plan-sheet";
import { SwapTray, type SwapIntent } from "@/components/today/swap-tray";
import { WhySheet } from "@/components/today/why-sheet";
import { Button, buttonStyle, cn, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { listOf } from "@/i18n/format";
import { occasionLabel } from "@/lib/domain/day";
import type { DayView, LookView, PieceView } from "@/lib/server/day-view";

type Day = "today" | "tomorrow";
type Undo = { look: LookView; releaseId: string | null; text: string };
type Notice = { text: string; undo?: Undo; retry?: () => void; replace?: boolean; error?: boolean };
type Worn = { id: string; lookKey: string };

const inline = "relative link after:absolute after:-inset-x-2 after:-inset-y-2.5";
const keyOf = (pieces: PieceView[]) => pieces.map((p) => p.id).sort().join("+");

export function DayScreen({ day, initial, name }: { day: Day; initial: DayView; name: string }) {
  const t = useT();
  const format = useFormat();
  const [view, setView] = useState(initial);
  const [looks, setLooks] = useState(initial.looks);
  const [index, setIndex] = useState(0);
  const [outerOff, setOuterOff] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"plan" | "why" | "pieces" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(initial.notice ? { text: initial.notice } : null);
  const [worn, setWorn] = useState<Worn | null>(initial.worn);
  const [saving, setSaving] = useState<"wear" | "plan" | "looks" | null>(null);
  /** Why the AI has no look for this day. */
  const [problem, setProblem] = useState<string | null>(null);
  /** The person agreed to go without a jacket today. */
  const waived = useRef(false);
  const [settled, setSettled] = useState<string | null>(null);
  const ready = useSyncExternalStore(() => () => {}, () => true, () => false);
  // Every input gets a number. Only the answer to the newest one may touch the screen.
  const latest = useRef(0);
  const confirmed = useRef(initial.looks);
  const trigger = useRef<string | null>(null);

  const look = looks[index] as LookView | undefined;
  const piece = look?.pieces.find((p) => p.id === picked) ?? null;
  const offPart = look?.notes.outerOff[0];
  const isWorn = !!look && worn?.lookKey === look.key;

  function show(next: DayView) {
    latest.current++;
    confirmed.current = next.looks;
    setView(next);
    setLooks(next.looks);
    setIndex(0);
    setOuterOff(false);
    setPicked(null);
    setWorn(next.worn);
    setNotice(next.notice ? { text: next.notice } : null);
    setProblem(null);
  }
  const place = (list: LookView[], at: number, next: LookView) => list.map((l, i) => (i === at ? next : l));

  async function commit(target: LookView, pending: Notice | null, work: () => ReturnType<typeof swapAction>) {
    const ticket = ++latest.current;
    const at = index;
    setLooks((list) => place(list, at, target));
    setPicked(null);
    setSettled(null);
    setNotice(pending);
    const answer = await work().catch(() => null);
    if (answer?.ok) confirmed.current = place(confirmed.current, at, answer.look);
    if (ticket !== latest.current) return;
    if (answer?.ok) {
      setLooks((list) => place(list, at, answer.look));
    } else if (answer) {
      setLooks(confirmed.current);
      setNotice({ text: answer.text, error: true });
    } else {
      setNotice({ text: t("today.offline.swap"), error: true, retry: () => void commit(target, pending, work), undo: pending?.undo });
    }
  }

  function swap({ preferred, notToday, acceptMore, target }: SwapIntent) {
    if (!look || !piece) return;
    const before = look;
    const draft: LookView = { ...look, key: keyOf(target), pieces: target, swaps: {}, role: "current", title: undefined, reason: undefined };
    const names = listOf(t, target.filter((p) => !before.pieces.some((b) => b.id === p.id)).map((p) => p.label));
    const text = names ? t(`today.swapped.${notToday ? day : "now"}`, { names }) : t("today.swapped.without", { name: piece.label });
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
    if (day === "tomorrow") {
      const answer = await undoSwapAction({ choice: day, itemIds: ids, releaseId: null }).catch(() => null);
      setSaving(null);
      if (answer?.ok) { setSettled(key); setNotice(null); } else setNotice({ text: answer ? answer.text : t("today.offline.look"), error: true, retry: answer ? undefined : () => void wear() });
      return;
    }
    const answer = await wearAction(ids).catch(() => null);
    setSaving(null);
    if (answer?.ok) {
      setWorn({ id: answer.wearId, lookKey: answer.lookKey });
      setNotice(null);
    } else if (answer) setNotice({ text: answer.text, error: true, replace: true });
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
  const go = (step: number) => {
    if (looks.length < 2) return;
    setIndex((i) => (i + step + looks.length) % looks.length);
    setOuterOff(false);
    setPicked(null);
    setNotice(null);
  };
  /** Asks the AI for the looks of this day. The server keeps them, so this happens once and not on every visit. */
  async function compose(again: boolean, signal?: AbortSignal) {
    const ticket = latest.current;
    const answer = await fetch("/api/looks", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day, again, waiveOuter: waived.current }), signal,
    }).then(async (r) => (await r.json()) as DayView & { error?: string }, () => null).catch(() => null);
    // Whoever changed the plan or swapped a piece in the meantime does not want this answer any more.
    if (signal?.aborted || ticket !== latest.current) return;
    if (answer?.looks) show({ ...answer, notice: answer.notice ?? view.notice });
    else if (again) setNotice({ text: answer?.error ?? t("today.offline.unchanged"), error: true });
    else setProblem(answer?.error ?? t("common.offline.server"));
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

  const other: Day = day === "today" ? "tomorrow" : "today";
  const otherLink = (
    <Link href={other === "today" ? "/" : "/?tag=morgen"} className="inline-flex min-h-11 items-center type-display text-title text-muted hover:text-ink">{t(`today.${other}`)}</Link>
  );

  return (
    <div data-ready={ready || undefined} className="mx-auto w-full max-w-7xl px-4 pt-3 md:px-6 lg:mx-0 lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-10 lg:px-10 lg:pt-10">
      <header className="lg:col-span-2">
        <p className="meta truncate text-muted">{format.shortDay(view.day)} · {t("today.hello", { name })}</p>
        <div className="flex flex-wrap items-baseline gap-x-4">
          {day === "tomorrow" && otherLink}
          <h1>{t(`today.${day}`)}</h1>
          {day === "today" && otherLink}
        </div>
        {view.weatherLine
          ? <p className="text-secondary">{view.weatherLine}</p>
          : <button type="button" onClick={() => setSheet("plan")} className="-my-2.5 min-h-11 text-left link">{t("today.askWeather")}</button>}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <button type="button" onClick={() => setSheet("plan")} aria-label={view.eveningOccasion ? t("today.occasionEvening", { occasion: occasionLabel(t, view.occasion), evening: occasionLabel(t, view.eveningOccasion) }) : t("today.occasion", { occasion: occasionLabel(t, view.occasion) })} className="-ml-1 min-h-11 px-1 text-left leading-5 active:opacity-60">
            <span className="flex items-center gap-1 type-label text-action">{occasionLabel(t, view.occasion)}<ChevronDown aria-hidden className="size-4 shrink-0" /></span>
            {view.eveningOccasion && <span className="block text-small text-muted">{t("today.then", { occasion: occasionLabel(t, view.eveningOccasion) })}</span>}
          </button>
          {look && offPart && (
            <div role="group" aria-label={t("today.timeOfDay")} className="flex overflow-clip rounded-button border border-control">
              {[false, true].map((off) => (
                <button key={String(off)} type="button" aria-pressed={outerOff === off} onClick={() => { setOuterOff(off); setNotice(null); }} className={cn("min-h-11 px-[12px] type-label text-action transition-colors min-[24rem]:px-[16px]", outerOff === off && "bg-selected text-on-selected")}>{t(`today.parts.${off ? offPart : "morning"}`)}</button>
              ))}
            </div>
          )}
        </div>
      </header>

      {view.ask ? (
        <section className="mt-2 lg:col-span-2 lg:mt-4">
          {problem ? (
            <div className="mt-8 max-w-md">
              <h2>{t("today.ai.failed")}</h2>
              <Message tone="error" className="mt-3">{problem}</Message>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button look="primary" size="tall" onClick={() => setProblem(null)}>{t("today.ai.retry")}</Button>
                <Button size="tall" busy={saving === "plan"} onClick={() => void reload(() => loadDayAction(day, waived.current, true))}>{t("today.ai.without")}</Button>
              </div>
            </div>
          ) : (
            <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-10">
              <div aria-hidden className="h-[clamp(15rem,calc(100svh-33rem),40rem)] rounded-image bg-tile opacity-60 motion-safe:animate-pulse lg:h-[min(44rem,calc(100dvh-14rem))]" />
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
                void reload(async () => {
                  waived.current = fix.kind === "waive_outer";
                  if (fix.kind === "release") await releaseItemAction(day, fix.itemId);
                  if (fix.kind === "unpin") return changePlanAction(day, { pinnedItemId: null });
                  return loadDayAction(day, fix.kind === "waive_outer");
                });
              }}>{view.conflict.fix.button}</Button>
            ))}
          {notice && <Message tone="error" className="mt-4">{notice.text}</Message>}
        </section>
      ) : (
        <>
          <Collage
            className="mt-2 h-[clamp(15rem,calc(100svh-33rem),40rem)] lg:mt-4 lg:h-[min(44rem,calc(100dvh-14rem))]"
            pieces={look.pieces} outerOff={outerOff} pinnedId={view.pinned?.id ?? null} selectedId={picked} onSwipe={go}
            onPick={(p) => { trigger.current = pieceKey(p, look.pieces); setPicked(p.id); }}
          />
          <div className="lg:mt-4 lg:flex lg:flex-col">
            <div className="mt-3 min-h-12">
              <p className="contents">
                {!notice && <>{outerOff && offPart ? t("today.jacketOff") : (look.notes.hint ?? look.reason ?? t("today.allFree"))} </>}
                <span role="status" aria-live="polite" className={cn(notice?.error && "text-error")}>
                  {notice && <>{notice.error && <TriangleAlert aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />}{notice.text} </>}
                </span>
                {notice?.undo && <><button type="button" onClick={() => undo(notice.undo!)} className={cn(inline, "mr-3 font-medium")}>{t("today.undo")}</button>{" "}</>}
                {notice?.replace && <button type="button" onClick={() => void reload(() => loadDayAction(day))} className={cn(inline, "font-medium")}>{t("today.viewReplacement")}</button>}
                {notice?.retry && saving === null && <button type="button" onClick={notice.retry} className={cn(inline, "font-medium")}>{t("today.saveAgain")}</button>}
                {!notice?.retry && !notice?.replace && <button type="button" onClick={() => setSheet("why")} className={inline}>{t("today.why")}</button>}
              </p>
            </div>

            {looks.length > 1 && (
              <div role="group" aria-label={t("today.suggestions")} className={cn("mt-3 grid gap-3", looks.length > 3 ? "grid-cols-4" : "grid-cols-3")}>
                {looks.map((l, i) => (
                  <button key={i} type="button" aria-pressed={i === index} onClick={() => go(i - index)} className="min-w-0 text-center text-small active:opacity-60">
                    <span className={cn("block rounded-image bg-tile shadow-image p-1.5", i === index && "ring-3 ring-primary")}><MiniCollage pieces={l.pieces} className="mx-auto h-16 w-15 max-w-full lg:h-28 lg:w-26" /></span>
                    <span className={cn("mt-1 block", i === index ? "text-ink" : "text-muted")}>{(l.role !== "current" && l.title) || t(`today.role.${l.role}`)}</span>
                  </button>
                ))}
              </div>
            )}
            {view.byAi && <Button look="plain" size="small" className="mt-2 -ml-3" busy={saving === "looks"} disabled={saving !== null} onClick={() => void composeAgain()}>{saving !== "looks" && <RefreshCw aria-hidden className="size-4" />}{t(saving === "looks" ? "today.ai.composing" : "today.ai.again")}</Button>}
            {view.limit && <p className="mt-3 text-small text-muted">{view.limit}</p>}

            <div className="fixed inset-x-0 bottom-[calc(var(--dock)+env(safe-area-inset-bottom))] z-20 border-t border-line bg-background px-4 py-2 flat:border-t-0 md:px-6 lg:border-t-0 flat:static flat:px-0 lg:static lg:mt-6 lg:px-0">
              <div className="mx-auto flex max-w-xl flex-wrap gap-2 min-[22rem]:gap-x-3">
                {isWorn || settled === look.key ? (
                  <>
                    <p role="status" className="flex min-h-13 min-w-32 flex-1 items-center gap-2 leading-5 font-medium text-ok"><Check aria-hidden className="size-5 shrink-0" />{t(isWorn ? "today.wornToday" : "today.keptTomorrow")}</p>
                    {isWorn && <Button size="tall" busy={saving === "wear"} onClick={unwear}>{t("today.correct")}</Button>}
                  </>
                ) : (
                  <>
                    <Button size="tall" onClick={() => setSheet("pieces")}>{t("today.swapPiece")}</Button>
                    <Button size="tall" look="primary" className="grow" busy={saving === "wear"} onClick={wear}>{t(day === "today" ? "today.wear" : "today.keep")}</Button>
                  </>
                )}
              </div>
            </div>
          </div>

          <SwapTray look={look} piece={piece} pinned={view.pinned?.id === picked} today={day} onClose={() => setPicked(null)} onSwap={swap}
            restoreFocus={() => document.querySelector<HTMLElement>(`[data-piece="${trigger.current}"] button`)?.focus({ preventScroll: true })} />
          <PiecePicker pieces={look.pieces} pinnedId={view.pinned?.id ?? null} open={sheet === "pieces"} onOpenChange={(o) => setSheet(o ? "pieces" : null)} onPick={(p) => { trigger.current = pieceKey(p, look.pieces); setSheet(null); setPicked(p.id); }} />
          {sheet === "why" && <WhySheet view={view} look={look} open onOpenChange={() => setSheet(null)} />}
        </>
      )}
      {sheet === "plan" && <PlanSheet view={view} open onOpenChange={() => setSheet(null)} onSave={(draft: PlanDraft) => void reload(() => changePlanAction(day, draft))} />}
    </div>
  );
}
