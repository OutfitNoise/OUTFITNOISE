"use client";
import { Check, ChevronDown, Settings } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { aiIdeaAction, changePlanAction, loadDayAction, releaseItemAction, swapAction, undoSwapAction, undoWearAction, wearAction } from "@/app/actions/day";
import { Collage, MiniCollage, pieceKey } from "@/components/today/collage";
import { PiecePicker } from "@/components/today/piece-picker";
import { PlanSheet, type PlanDraft } from "@/components/today/plan-sheet";
import { SwapTray, type SwapIntent } from "@/components/today/swap-tray";
import { WhySheet } from "@/components/today/why-sheet";
import { Button, buttonStyle, cn } from "@/components/ui";
import { OCCASIONS } from "@/lib/domain/day";
import type { DayView, LookView, PieceView } from "@/lib/server/day-view";

type Day = "today" | "tomorrow";
type Undo = { look: LookView; releaseId: string | null; text: string };
type Notice = { text: string; undo?: Undo; retry?: () => void; replace?: boolean; error?: boolean };
type Worn = { id: string; lookKey: string };

const ROLE: Record<LookView["role"], string> = { idea: "Idee der KI", favorite: "Vertraut", surprise: "Mal anders", practical: "Praktisch", current: "Deine Wahl" };
const PART: Record<string, string> = { midday: "Mittags", evening: "Abends" };
const OFFLINE = "Keine Verbindung zum Server.";
const inline = "relative text-accent underline underline-offset-4 after:absolute after:-inset-x-2 after:-inset-y-2.5";
const keyOf = (pieces: PieceView[]) => pieces.map((p) => p.id).sort().join("+");

export function DayScreen({ day, initial }: { day: Day; initial: DayView }) {
  const [view, setView] = useState(initial);
  const [looks, setLooks] = useState(initial.looks);
  const [index, setIndex] = useState(0);
  const [outerOff, setOuterOff] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const [sheet, setSheet] = useState<"plan" | "why" | "pieces" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(initial.notice ? { text: initial.notice } : null);
  const [worn, setWorn] = useState<Worn | null>(initial.worn);
  const [saving, setSaving] = useState<"wear" | "plan" | null>(null);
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
      setNotice({ text: `${OFFLINE} Der Tausch ist noch nicht gespeichert.`, error: true, retry: () => void commit(target, pending, work), undo: pending?.undo });
    }
  }

  function swap({ preferred, notToday, acceptMore, target }: SwapIntent) {
    if (!look || !piece) return;
    const before = look;
    const draft: LookView = { ...look, key: keyOf(target), pieces: target, swaps: {}, role: "current" };
    const gained = target.filter((p) => !before.pieces.some((b) => b.id === p.id)).map((p) => p.label).join(" und ");
    const text = gained ? `${notToday ? (day === "today" ? "Für heute" : "Für morgen") : "Jetzt"}: ${gained}.` : `Ohne ${piece.label}.`;
    void commit(draft, { text, undo: { look: before, releaseId: notToday ? piece.id : null, text: `Wieder ${piece.label}.` } }, () =>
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
      if (answer?.ok) { setSettled(key); setNotice(null); } else setNotice({ text: answer ? answer.text : `${OFFLINE} Dein Look bleibt hier stehen.`, error: true, retry: answer ? undefined : () => void wear() });
      return;
    }
    const answer = await wearAction(ids).catch(() => null);
    setSaving(null);
    if (answer?.ok) {
      setWorn({ id: answer.wearId, lookKey: answer.lookKey });
      setNotice(null);
    } else if (answer) setNotice({ text: answer.text, error: true, replace: true });
    else setNotice({ text: `${OFFLINE} Dein Look bleibt hier stehen.`, error: true, retry: () => void wear() });
  }
  async function unwear() {
    if (!worn || saving) return;
    setSaving("wear");
    const ok = await undoWearAction(worn.id).then(() => true, () => false);
    setSaving(null);
    if (ok) { setWorn(null); setNotice({ text: "Eintrag zurückgenommen." }); } else setNotice({ text: `${OFFLINE} Der Eintrag steht noch.`, error: true });
  }
  async function reload(work: () => Promise<DayView>) {
    setSaving("plan");
    setSheet(null);
    const next = await work().catch(() => null);
    setSaving(null);
    if (next) show(next); else setNotice({ text: `${OFFLINE} Es wurde nichts geändert.`, error: true });
  }
  const go = (step: number) => {
    if (looks.length < 2) return;
    setIndex((i) => (i + step + looks.length) % looks.length);
    setOuterOff(false);
    setPicked(null);
    setNotice(null);
  };
  // An extra thought from the own AI provider. It only ever joins the row and never replaces what is on screen.
  useEffect(() => {
    if (!initial.wantsIdea || initial.looks.length === 0) return;
    let current = true;
    aiIdeaAction(day, initial.looks.map((l) => l.pieces.map((p) => p.id))).then((idea) => {
      if (!current || !idea || latest.current !== 0) return;
      confirmed.current = [...confirmed.current, idea];
      setLooks((list) => [...list, idea]);
    }, () => {});
    return () => { current = false; };
  }, [day, initial]);

  const other: Day = day === "today" ? "tomorrow" : "today";
  const otherLink = (
    <Link href={other === "today" ? "/" : "/?tag=morgen"} className="inline-flex min-h-11 items-center text-title font-semibold tracking-tight text-muted opacity-75 hover:opacity-100">{other === "today" ? "Heute" : "Morgen"}</Link>
  );

  return (
    <div data-ready={ready || undefined} className="mx-auto w-full max-w-6xl px-5 pb-40 pt-[max(0.5rem,env(safe-area-inset-top))] lg:grid lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-x-10 lg:pb-10 lg:pt-8">
      <header className="lg:col-span-2">
        <div className="flex items-start justify-between">
          <div className="flex flex-wrap items-baseline gap-x-4">
            {day === "tomorrow" && otherLink}
            <h1>{day === "today" ? "Heute" : "Morgen"}</h1>
            {day === "today" && otherLink}
          </div>
          <Link href="/einstellungen" aria-label="Einstellungen" className="-mr-3 grid size-11 shrink-0 place-items-center lg:hidden"><Settings aria-hidden className="size-5.5" /></Link>
        </div>
        {view.weatherLine
          ? <p className="text-muted">{view.weatherLine}</p>
          : <button type="button" onClick={() => setSheet("plan")} className="-my-2.5 min-h-11 text-left text-accent underline underline-offset-4">Wie wird das Wetter?</button>}
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
          <button type="button" onClick={() => setSheet("plan")} aria-label={`Anlass: ${OCCASIONS[view.occasion].label}${view.eveningOccasion ? `, abends ${OCCASIONS[view.eveningOccasion].label}` : ""}. Ändern`} className="-ml-1 min-h-11 rounded-control px-1 text-left leading-5 active:opacity-60">
            <span className="flex items-center gap-1 font-medium">{OCCASIONS[view.occasion].label}<ChevronDown aria-hidden className="size-4 shrink-0" /></span>
            {view.eveningOccasion && <span className="block text-small text-muted">dann {OCCASIONS[view.eveningOccasion].label}</span>}
          </button>
          {look && offPart && (
            <div role="group" aria-label="Tageszeit" className="flex rounded-full bg-surface p-0.5">
              {[false, true].map((off) => (
                <button key={String(off)} type="button" aria-pressed={outerOff === off} onClick={() => { setOuterOff(off); setNotice(null); }} className={cn("min-h-11 rounded-full px-[12px] text-small transition-colors min-[24rem]:px-[16px]", outerOff === off && "bg-raised font-medium shadow-sm")}>{off ? PART[offPart] : "Morgens"}</button>
              ))}
            </div>
          )}
        </div>
      </header>

      {!look ? (
        <section className="mt-10 max-w-md lg:col-span-2">
          <h2 className="text-title leading-tight">Heute fehlt etwas</h2>
          <p className="mt-3">{view.conflict?.text}</p>
          {view.conflict?.fix && (view.conflict.fix.kind === "add"
            ? <Link href="/schrank?neu=1" className={buttonStyle({ look: "primary", size: "tall", className: "mt-6" })}>{view.conflict.fix.button}</Link>
            : (
              <Button look="primary" size="tall" className="mt-6" busy={saving === "plan"} onClick={() => {
                const fix = view.conflict!.fix!;
                void reload(async () => {
                  if (fix.kind === "release") await releaseItemAction(day, fix.itemId);
                  if (fix.kind === "unpin") return changePlanAction(day, { pinnedItemId: null });
                  return loadDayAction(day, fix.kind === "waive_outer");
                });
              }}>{view.conflict.fix.button}</Button>
            ))}
          {notice && <p role="alert" className="mt-4 text-small text-error">{notice.text}</p>}
        </section>
      ) : (
        <>
          <Collage
            className="mt-2 h-[clamp(15rem,calc(100svh-27.25rem),40rem)] lg:mt-4 lg:h-[min(44rem,calc(100dvh-14rem))]"
            pieces={look.pieces} outerOff={outerOff} pinnedId={view.pinned?.id ?? null} selectedId={picked} onSwipe={go}
            onPick={(p) => { trigger.current = pieceKey(p, look.pieces); setPicked(p.id); }}
          />
          <div className="lg:mt-4 lg:flex lg:flex-col">
            <div className="mt-3 min-h-12">
              <p className="contents">
                {!notice && <>{outerOff && offPart ? "Jacke ablegen, der Rest bleibt an." : (look.notes.hint ?? "Alles davon ist frei und passt zusammen.")} </>}
                <span role="status" aria-live="polite" className={cn(notice?.error && "text-error")}>
                  {notice && <>{notice.text} </>}
                </span>
                {notice?.undo && <><button type="button" onClick={() => undo(notice.undo!)} className={cn(inline, "mr-3 font-medium")}>Rückgängig</button>{" "}</>}
                {notice?.replace && <button type="button" onClick={() => void reload(() => loadDayAction(day))} className={cn(inline, "font-medium")}>Ersatz ansehen</button>}
                {notice?.retry && saving === null && <button type="button" onClick={notice.retry} className={cn(inline, "font-medium")}>Nochmal speichern</button>}
                {!notice?.retry && !notice?.replace && <button type="button" onClick={() => setSheet("why")} className={inline}>Warum?</button>}
              </p>
            </div>

            {looks.length > 1 && (
              <div role="group" aria-label="Vorschläge" className={cn("mt-3 grid gap-3", looks.length > 3 ? "grid-cols-4" : "grid-cols-3")}>
                {looks.map((l, i) => (
                  <button key={i} type="button" aria-pressed={i === index} onClick={() => go(i - index)} className="min-w-0 text-center text-small active:opacity-60">
                    <span className={cn("block rounded-xl bg-surface p-1.5", i === index && "ring-3 ring-accent")}><MiniCollage pieces={l.pieces} className="mx-auto h-16 w-15 lg:h-28 lg:w-26" /></span>
                    <span className={cn("mt-1 block", i === index ? "font-medium" : "text-muted")}>{ROLE[l.role]}</span>
                  </button>
                ))}
              </div>
            )}
            {view.limit && <p className="mt-3 text-small text-muted">{view.limit}</p>}

            <div className="fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 bg-paper px-5 py-2 flat:static flat:px-0 lg:static lg:mt-6 lg:px-0">
              <div className="mx-auto flex max-w-xl flex-wrap gap-x-3 gap-y-2">
                {isWorn || settled === look.key ? (
                  <>
                    <p role="status" className="flex min-h-13 grow items-center gap-2 font-medium text-ok"><Check aria-hidden className="size-5 shrink-0" />{isWorn ? "Für heute eingetragen" : "Für morgen gemerkt"}</p>
                    {isWorn && <Button size="tall" busy={saving === "wear"} onClick={unwear}>Korrigieren</Button>}
                  </>
                ) : (
                  <>
                    <Button size="tall" onClick={() => setSheet("pieces")}>Teil tauschen</Button>
                    <Button size="tall" look="primary" className="grow" busy={saving === "wear"} onClick={wear}>{day === "today" ? "Heute getragen" : "Für morgen merken"}</Button>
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
