"use client";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { answerFitAction, feedbackAction, saveOutfitAction } from "@/app/actions/day";
import { Button, Field, Input, Message, Sheet } from "@/components/ui";
import type { DayView, LookView } from "@/lib/server/day-view";
import { FEEDBACK_REASONS, type FeedbackReason } from "@/lib/domain/feedback";

const PART: Record<string, string> = { morning: "Morgens", midday: "Mittags", evening: "Abends" };
const time = (iso: string) => new Date(iso).toLocaleString("de-DE", { weekday: "short", hour: "2-digit", minute: "2-digit" });
type Note = { tone: "ok" | "error"; text: string } | null;

export function WhySheet({ view, look, open, onOpenChange }: { view: DayView; look: LookView; open: boolean; onOpenChange: (open: boolean) => void }) {
  const ids = look.pieces.map((p) => p.id);
  const [verdict, setVerdict] = useState<1 | -1 | null>(null);
  const [reasons, setReasons] = useState<FeedbackReason[]>([]);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [fit, setFit] = useState<boolean | null>(null);
  const attempt = async (work: () => Promise<{ ok: boolean; text?: string } | void>, done: string) => {
    const result = await work().catch(() => ({ ok: false, text: "Nicht gespeichert. Prüfe deine Verbindung und versuch es noch einmal." }));
    setNote(result && !result.ok ? { tone: "error", text: result.text ?? "Nicht gespeichert." } : { tone: "ok", text: done });
  };
  const rate = (value: 1 | -1, next: FeedbackReason[]) => {
    setVerdict(value);
    setReasons(next);
    void attempt(() => feedbackAction(ids, value, next), "Gemerkt. Unter Einstellungen kannst du Gelerntes ändern.");
  };
  const source = view.weatherSource;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title="Warum dieser Look?">
      <div className="space-y-6">
        <ul className="space-y-3">
          {look.notes.reasons.map((r) => <li key={r.text}>{r.text}<span className="block text-small text-muted">Grundlage: {r.basis}</span></li>)}
        </ul>
        {look.notes.fitQuestion && (
          <div>
            <p>{look.notes.fitQuestion.text}</p>
            <p className="text-small text-muted">Das steht nicht in deinen Daten. Probier es kurz an.</p>
            <div className="mt-2 flex gap-3">
              {[true, false].map((fits) => (
                <Button key={String(fits)} aria-pressed={fit === fits} look={fit === fits ? "primary" : "quiet"} onClick={() => { setFit(fits); void attempt(() => answerFitAction(look.notes.fitQuestion!.innerId, look.notes.fitQuestion!.outerId, fits), fits ? "Gemerkt: passt zusammen." : "Gemerkt. Diese beiden kommen nicht mehr übereinander."); }}>{fits ? "Passt" : "Passt nicht"}</Button>
              ))}
            </div>
          </div>
        )}
        <section>
          <h2>Wetter</h2>
          {view.hours.length > 0 ? (
            <>
              <dl className="mt-1 space-y-1">
                {view.hours.map((h) => (
                  <div key={h.part} className="flex justify-between"><dt>{PART[h.part]}</dt><dd>{Math.round(h.temperature)}°{h.rain ? ", Regen" : ", trocken"}{h.windy ? ", windig" : ""}</dd></div>
                ))}
              </dl>
              <p className="mt-1 text-small text-muted">{source.kind === "manual" ? "Von dir angegeben." : source.kind === "forecast" ? `Open-Meteo${source.place ? ` für ${source.place}` : ""}, Stand ${time(source.fetchedAt)}.` : ""}</p>
            </>
          ) : <p className="mt-1 text-small text-muted">Für diesen Tag liegt kein Wetter vor. Der Look richtet sich nur nach dem Anlass.</p>}
        </section>
        <section>
          <h2>Wie findest du ihn?</h2>
          <div className="mt-2 flex gap-3">
            <Button aria-pressed={verdict === 1} look={verdict === 1 ? "primary" : "quiet"} onClick={() => rate(1, [])}><ThumbsUp aria-hidden className="size-5" />Gefällt mir</Button>
            <Button aria-pressed={verdict === -1} look={verdict === -1 ? "primary" : "quiet"} onClick={() => rate(-1, [])}><ThumbsDown aria-hidden className="size-5" />Eher nicht</Button>
          </div>
          {verdict && (
            <fieldset className="mt-3">
              <legend className="text-small text-muted">Woran liegt es? Das kannst du auch weglassen.</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {Object.entries(FEEDBACK_REASONS).filter(([, r]) => r.verdict === verdict).map(([key, r]) => {
                  const on = reasons.includes(key as FeedbackReason);
                  return <Button key={key} size="small" aria-pressed={on} look={on ? "primary" : "quiet"} onClick={() => rate(verdict, on ? reasons.filter((x) => x !== key) : [...reasons, key as FeedbackReason])}>{r.label}</Button>;
                })}
              </div>
            </fieldset>
          )}
        </section>
        <form className="flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); void attempt(() => saveOutfitAction(ids, title, "suggestion"), "Liegt jetzt unter Outfits."); }}>
          <div className="flex-1"><Field label="Für später merken"><Input value={title} maxLength={80} placeholder="Name, wenn du magst" onChange={(e) => setTitle(e.target.value)} /></Field></div>
          <Button type="submit">Merken</Button>
        </form>
        <div aria-live="polite" className="min-h-5">{note && <Message tone={note.tone}>{note.text}</Message>}</div>
      </div>
    </Sheet>
  );
}
