"use client";
import { ArrowUp, Camera, Pin } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { clearChatAction, declineBrandAction, rateAnswerAction, setBrandAction } from "@/app/actions/chat";
import { rateItemAction } from "@/app/actions/day";
import { changeMemoryAction } from "@/app/actions/style";
import { Feedback } from "@/components/feedback";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, cn, Message, Sheet } from "@/components/ui";
import { ANSWER_REASONS } from "@/lib/domain/feedback";
import type { ChatMessage, ChatView } from "@/lib/server/chat";
import type { PieceView } from "@/lib/server/day-view";
import { LookCard } from "./look-card";

const LOST = "Keine Verbindung. Deine Nachricht steht noch im Textfeld.";
type Sent = { requestKey: string; text: string; swapId: string | null };

const Wave = () => (
  <p role="status" className="flex items-center gap-3 text-muted">
    <span aria-hidden className="flex h-6 items-center gap-1">
      {[10, 18, 24, 16, 8].map((height, i) => <span key={i} className="w-0.75 bg-primary motion-safe:animate-wave" style={{ height, animationDelay: `${i * -170}ms` }} />)}
    </span>
    <span className="text-small">Noise AI antwortet …</span>
  </p>
);

/** Something Noise AI may only do after a yes. */
function Ask({ text, yes, no, onYes, onNo }: { text: ReactNode; yes: string; no: string; onYes: () => Promise<{ ok: boolean; text?: string } | void>; onNo?: () => Promise<void> }) {
  const [state, setState] = useState<"open" | "busy" | "yes" | "no">("open");
  const [error, setError] = useState("");
  const answer = async (to: "yes" | "no") => {
    setState("busy");
    const result = (await (to === "yes" ? onYes() : (onNo?.() ?? Promise.resolve())).catch(() => ({ ok: false, text: "Keine Verbindung. Es wurde nichts geändert." }))) ?? { ok: true };
    setState(result.ok ? to : "open");
    setError(result.ok ? "" : (result.text ?? "Das hat nicht geklappt."));
  };
  return (
    <div className="border-l-2 border-primary pl-4">
      <p>{text}</p>
      {state === "yes" || state === "no"
        ? <p role="status" className="mt-1 text-small text-muted">{state === "yes" ? "Gespeichert." : "Nicht gespeichert."}</p>
        : <div className="mt-2 flex flex-wrap gap-2"><Button size="small" disabled={state === "busy"} onClick={() => answer("yes")}>{yes}</Button><Button size="small" look="plain" disabled={state === "busy"} onClick={() => answer("no")}>{no}</Button></div>}
      {error && <Message tone="error" className="mt-2">{error}</Message>}
    </div>
  );
}

export function Chat({ initial, suggestions, followUps, canSee, children }: {
  initial: ChatView; suggestions: string[]; /** Questions that fit what the conversation starts with. */ followUps: string[]; /** The provider reads pictures. */ canSee: boolean;
  /** Shown until the first message. */ children: ReactNode;
}) {
  const [{ messages, state }, setView] = useState(initial);
  const [text, setText] = useState("");
  const [waiting, setWaiting] = useState<Sent | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<PieceView | null>(null);
  const [opinion, setOpinion] = useState("");
  const [judged, setJudged] = useState<ChatMessage | null>(null);
  const [clearing, setClearing] = useState<"no" | "ask" | "busy">("no");
  const running = useRef<AbortController | null>(null);
  /** A message whose answer got lost on the way. Sent again it keeps its key, so the provider is not paid twice. */
  const lost = useRef<Sent | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const last = useRef<HTMLLIElement>(null);
  const seen = useRef(false);

  // The newest question goes to the top, so that a long answer is read from its beginning.
  useEffect(() => {
    if (!messages.length && !waiting) return;
    const first = !seen.current;
    seen.current = true;
    const frame = requestAnimationFrame(() => last.current?.scrollIntoView({ block: "start", behavior: first || matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }));
    return () => cancelAnimationFrame(frame);
  }, [messages.length, waiting]);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  async function send(message: string, swapId: string | null = null) {
    const said = message.trim();
    if (!said || waiting) return;
    const again = lost.current?.text === said && lost.current.swapId === swapId ? lost.current : null;
    const sent = again ?? { requestKey: crypto.randomUUID(), text: said, swapId };
    lost.current = null;
    setWaiting(sent);
    setText("");
    setError("");
    const { signal } = (running.current = new AbortController());
    try {
      const body = JSON.stringify({ ...sent, current: state.current.map((p) => p.id), keep: state.keep, ratingId: state.ratingId });
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal }).catch(() => {
        if (signal.aborted) throw new Error("Abgebrochen. Was dein Anbieter schon gerechnet hat, kann er trotzdem zählen.");
        lost.current = sent;
        throw new Error(LOST);
      });
      const answer = (await response.json().catch(() => ({}))) as ChatView & { error?: string };
      if (!response.ok || !answer.messages) throw new Error(answer.error ?? "Das hat nicht geklappt. Versuch es noch einmal.");
      setView(answer);
    } catch (e) {
      setError((e as Error).message);
      setText((now) => now || said);
    } finally {
      setWaiting(null);
    }
  }
  const keep = (id: string) => setView((v) => ({ ...v, state: { ...v.state, keep: v.state.keep.includes(id) ? v.state.keep.filter((k) => k !== id) : [...v.state.keep, id] } }));
  const use = (pieces: PieceView[]) => setView((v) => ({ ...v, state: { ...v.state, current: pieces, keep: v.state.keep.filter((id) => pieces.some((p) => p.id === id)) } }));
  async function like(piece: PieceView, verdict: 1 | -1) {
    const result = await rateItemAction(piece.id, verdict).catch(() => ({ ok: false as const, text: "Keine Verbindung. Nicht gespeichert." }));
    setOpinion(result.ok ? (verdict === 1 ? "Gemerkt: kommt öfter vor." : "Gemerkt: kommt seltener vor.") : result.text);
  }
  async function clear() {
    setClearing("busy");
    const done = await clearChatAction().then(() => true, () => false);
    if (done) { setView({ messages: [], state: { current: [], keep: [], ratingId: null } }); setText(""); seen.current = false; }
    setError(done ? "" : "Keine Verbindung. Euer Gespräch ist noch da.");
    setClearing("no");
  }
  const onKey = (e: KeyboardEvent) => {
    // On a touch keyboard Enter makes a new line; there the button sends.
    if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing || matchMedia("(pointer: coarse)").matches) return;
    e.preventDefault();
    void send(text);
  };

  const newest = messages.at(-1);
  const lookKey = state.current.map((p) => p.id).sort().join();
  const chips = followUps.length && messages.length === initial.messages.length ? followUps
    : !newest ? suggestions : newest.looks.length ? ["Andere Kombination", "Etwas mutiger", "Warum dieser Look?"] : [];
  const chipRow = !waiting && chips.length > 0 && (
    <div role="group" aria-label="Schnelle Antworten" className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4 md:mx-0 md:flex-wrap md:px-0">
      {chips.map((chip) => <button key={chip} type="button" onClick={() => send(chip)} className="min-h-11 shrink-0 border border-control px-3 text-small hover:bg-hover active:bg-active">{chip}</button>)}
    </div>
  );
  const lastQuestion = waiting ? -1 : messages.findLastIndex((m) => m.from === "person");
  const bubble = "ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words bg-raised px-4 py-2.5";
  return (
    <>
      <div className="flex-1">
        {messages.length > 0 || waiting ? (
          <>
            <div className="flex items-center justify-between gap-4">
              <h1 className="text-title">Noise AI</h1>
              <Button size="small" look="plain" disabled={!!waiting} onClick={() => setClearing("ask")}>Neu beginnen</Button>
            </div>
            <p className="mt-1 flex flex-wrap gap-x-5 text-small">
              <Link href="/stil" className="link inline-flex min-h-11 items-center">Style DNA</Link><Link href="/einstellungen/memory" className="link inline-flex min-h-11 items-center">Memory</Link>
              {canSee && <Link href="/outfits/kritik" className="link inline-flex min-h-11 items-center">Outfit beurteilen</Link>}
            </p>
            <div role="log" aria-label="Gespräch"><ol className="mt-6 space-y-8 pb-8">
              {messages.map((m, i) => (
                <li key={m.id} ref={i === lastQuestion ? last : undefined} className="scroll-mt-17 lg:scroll-mt-6">
                  {m.from === "person" ? <p className={bubble}><span className="sr-only">Du: </span>{m.text}</p> : (
                    <div className="space-y-4">
                      <p className="max-w-prose whitespace-pre-wrap break-words"><span className="sr-only">Noise AI: </span>{m.text}</p>
                      {m.looks.length > 0 && (
                        <ul aria-label="Vorschläge" className="no-bar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 md:mx-0 md:scroll-px-0 md:px-0">
                          {m.looks.map((look) => <LookCard key={look.itemIds.join()} look={look} active={[...look.itemIds].sort().join() === lookKey} onUse={() => look.pieces && use(look.pieces)} />)}
                        </ul>
                      )}
                      {m.dropped && <p className="text-small text-muted">{m.looks.length ? "Ein weiterer Vorschlag" : "Der vorgeschlagene Look"} passte nicht zu deinem Closet oder zu dem, was du behalten willst. Deshalb fehlt er hier.</p>}
                      {m.remember && <Ask text={<>Soll ich mir das merken? „{m.remember.text}“</>} yes="Merken" no="Nein" onYes={() => changeMemoryAction(m.remember!.memoryId, "confirm")} onNo={() => changeMemoryAction(m.remember!.memoryId, "delete")} />}
                      {m.brand && m === newest && <Ask text={<>{m.brand.label}: Marke „{m.brand.brand}“ im Closet eintragen?</>} yes="Eintragen" no="Nein" onYes={() => setBrandAction(m.brand!.itemId, m.brand!.brand)} onNo={() => declineBrandAction(m.id)} />}
                      <Button size="small" look="plain" className="-ml-3 text-muted" onClick={() => setJudged(m)}>Antwort bewerten</Button>
                    </div>
                  )}
                </li>
              ))}
              {waiting && <li ref={last} className="scroll-mt-17 space-y-8 lg:scroll-mt-6"><p className={bubble}><span className="sr-only">Du: </span>{waiting.text}</p><Wave /></li>}
            </ol></div>
            <div className="pb-6 empty:hidden">{chipRow}</div>
          </>
        ) : children}
      </div>

      <div data-composer className="sticky bottom-[calc(var(--dock)+env(safe-area-inset-bottom))] z-20 -mx-4 border-t border-line bg-background px-4 pb-3 pt-3 md:-mx-6 md:px-6 lg:bottom-0 lg:mx-0 lg:px-0 lg:pb-6">
        <div aria-live="polite">{error && <Message tone="error" className="mb-3">{error}</Message>}</div>
        {!messages.length && <div className="mb-3 empty:hidden">{chipRow}</div>}
        {state.current.length > 0 && (
          <ul aria-label="Darüber sprecht ihr" className="no-bar -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 md:mx-0 md:px-0">
            {state.current.map((p) => {
              const pinned = state.keep.includes(p.id);
              return (
                <li key={p.id} className="shrink-0">
                  <button type="button" aria-haspopup="dialog" aria-label={`${p.label}${pinned ? ", bleibt" : ""}`} disabled={!!waiting} onClick={() => { setOpinion(""); setPicked(p); }} className={cn("relative block size-12 bg-tile p-1", pinned && "outline-2 -outline-offset-2 outline-primary")}>
                    <GarmentPicture piece={p} eager />
                    {pinned && <span aria-hidden className="absolute right-0 top-0 bg-primary p-0.5 text-on-primary"><Pin className="size-3" /></span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void send(text); }}>
          {canSee && <Link href="/outfits/kritik" aria-label="Outfit-Foto beurteilen" title="Outfit-Foto beurteilen" className="grid size-12 shrink-0 place-items-center border border-control hover:bg-hover active:bg-active"><Camera aria-hidden className="size-5" /></Link>}
          <textarea
            ref={field} rows={1} value={text} maxLength={1000} aria-label="Nachricht an Noise AI" placeholder="Frag Noise AI" onChange={(e) => setText(e.target.value)} onKeyDown={onKey}
            className="block max-h-40 min-h-12 min-w-0 flex-1 resize-none bg-surface px-3 py-2.5 text-body text-ink ring-1 ring-inset ring-control placeholder:text-muted"
          />
          {waiting
            ? <Button className="shrink-0" onClick={() => running.current?.abort()}>Abbrechen</Button>
            : <button type="submit" aria-label="Senden" title="Senden" disabled={!text.trim()} className={buttonStyle({ look: "primary", className: "size-12 shrink-0 px-0" })}><ArrowUp aria-hidden className="size-6" /></button>}
        </form>
      </div>

      <Sheet open={!!picked} onOpenChange={(on) => { if (!on) setPicked(null); }} title={picked?.label ?? ""} description={[picked?.brand, picked?.detail].filter(Boolean).join(" · ") || undefined}>
        {picked && (
          <div className="space-y-3">
            <div className="mx-auto h-44 w-full bg-tile p-3"><GarmentPicture piece={picked} eager /></div>
            <Button className="w-full" aria-pressed={state.keep.includes(picked.id)} onClick={() => keep(picked.id)}><Pin aria-hidden className="size-5" />{state.keep.includes(picked.id) ? "Bleibt im Look" : "Behalten"}</Button>
            <Button className="w-full" onClick={() => { setPicked(null); void send(`Tausch nur dieses Teil: ${picked.label}`, picked.id); }}>Anderes Teil vorschlagen</Button>
            <div className="flex gap-3">
              <Button size="small" className="flex-1" onClick={() => like(picked, 1)}>Mag ich</Button>
              <Button size="small" className="flex-1" onClick={() => like(picked, -1)}>Mag ich weniger</Button>
            </div>
            <Link href={`/schrank?teil=${picked.id}`} className={buttonStyle({ look: "plain", className: "w-full" })}>Im Closet öffnen</Link>
            <p role="status" className="min-h-5 text-small text-muted">{opinion}</p>
          </div>
        )}
      </Sheet>
      <Sheet open={!!judged} onOpenChange={(on) => { if (!on) setJudged(null); }} title="War die Antwort hilfreich?">
        {judged && (
          <Feedback legend="War die Antwort hilfreich?" reasons={ANSWER_REASONS} initial={judged.feedback} done="Danke. Das fließt in die nächste Antwort ein."
            save={async (feedback) => {
              const result = await rateAnswerAction({ about: "message", id: judged.id, ...feedback });
              if (result.ok) setView((v) => ({ ...v, messages: v.messages.map((m) => (m.id === judged.id ? { ...m, feedback } : m)) }));
              return result;
            }} />
        )}
      </Sheet>
      <Sheet open={clearing !== "no"} onOpenChange={(on) => { if (!on) setClearing("no"); }} title="Neu beginnen?" description="Euer Gespräch wird gelöscht. Memory, gemerkte Looks und dein Closet bleiben."
        footer={<div className="flex gap-3"><Button className="flex-1" onClick={() => setClearing("no")}>Behalten</Button><Button look="danger" className="flex-1" busy={clearing === "busy"} disabled={clearing === "busy"} onClick={clear}>Löschen</Button></div>}>
        {null}
      </Sheet>
    </>
  );
}
