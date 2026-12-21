"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { changeLearnedAction, changeMemoryAction, resetMemoryAction, saveMemoryAction, setLearningAction } from "@/app/actions/style";
import { forgetIgnoredAction } from "@/app/actions/rating";
import { Area, Button, Field, Input, Message, Sheet, Toggle } from "@/components/ui";

type Entry = { id: string; text: string; validUntil: string | null; muted: boolean; confirmed: boolean };
type Learned = { key: string; text: string; weight: number; evidence: number; confirmed: boolean; muted: boolean };
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("de-DE");
/** Said once and not yet answered with yes or no. */
const isOpen = (l: Learned) => l.evidence === 1 && !l.confirmed && !l.muted;

const Row = ({ text, note, off, children }: { text: string; note: string; off: boolean; children: ReactNode }) => (
  <li className="py-3">
    <p className={off ? "text-muted line-through" : ""}>{text}</p>
    <p className="text-small text-muted">{note}</p>
    <div className="-ml-3 mt-1 flex flex-wrap gap-x-2">{children}</div>
  </li>
);
const Group = ({ title, empty, children }: { title: string; empty?: string; children: ReactNode[] }) =>
  children.length || empty ? <section className="mt-10"><h2>{title}</h2>{children.length ? <ul className="mt-2 divide-y divide-line">{children}</ul> : <p className="mt-2 text-muted">{empty}</p>}</section> : null;

export function Memory({ entries, learned, ignored, learning, today }: { entries: Entry[]; learned: Learned[]; ignored: { id: string; label: string }[]; learning: boolean; today: string }) {
  const router = useRouter();
  const [busy, start] = useTransition();
  const [draft, setDraft] = useState<{ id: string | null; text: string; validUntil: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const run = (work: () => Promise<{ ok: boolean; text?: string } | void>, done?: () => void) => start(async () => {
    const result = (await work().catch(() => ({ ok: false, text: "Keine Verbindung. Es wurde nichts geändert." }))) ?? { ok: true };
    setProblem(result.ok ? "" : (result.text ?? "Das hat nicht geklappt."));
    if (result.ok) done?.();
    router.refresh();
  });
  const act = (label: string, work: () => Promise<void>) => <Button size="small" look="plain" disabled={busy} onClick={() => run(work)}>{label}</Button>;

  const entry = (e: Entry) => {
    const over = e.validUntil !== null && e.validUntil < today;
    return (
      <Row key={e.id} text={e.text} off={e.muted || over} note={[e.validUntil ? `${over ? "Abgelaufen am" : "Gilt bis"} ${day(e.validUntil)}` : "Von dir festgehalten", e.muted && "ausgeschaltet"].filter(Boolean).join(", ")}>
        <Button size="small" look="plain" disabled={busy} onClick={() => { setProblem(""); setDraft({ id: e.id, text: e.text, validUntil: e.validUntil ?? "" }); }}>Ändern</Button>
        {act(e.muted ? "Einschalten" : "Ausschalten", () => changeMemoryAction(e.id, e.muted ? "unmute" : "mute"))}
        {act("Löschen", () => changeMemoryAction(e.id, "delete"))}
      </Row>
    );
  };
  const guess = (e: Entry) => (
    <Row key={e.id} text={e.text} off={false} note="Vorschlag aus eurem Gespräch, zählt noch nicht">
      {act("Stimmt", () => changeMemoryAction(e.id, "confirm"))}
      {act("Nein", () => changeMemoryAction(e.id, "delete"))}
    </Row>
  );
  const preference = (l: Learned) => (
    <Row key={l.key} text={l.text} off={l.muted} note={[l.confirmed ? "Von dir bestätigt" : l.evidence === 1 ? "Einmal gesagt" : `${l.evidence}-mal gesagt`, l.muted && "zählt gerade nicht"].filter(Boolean).join(", ")}>
      {isOpen(l) && act("Stimmt", () => changeLearnedAction(l.key, "confirm"))}
      {act(l.muted ? "Wieder beachten" : "Stimmt nicht", () => changeLearnedAction(l.key, l.muted ? "unmute" : "mute"))}
      {act("Löschen", () => changeLearnedAction(l.key, "delete"))}
    </Row>
  );
  return (
    <>
      <div aria-live="polite">{problem && !draft && !asking && <Message tone="error" className="mt-4">{problem}</Message>}</div>
      <Button look="primary" size="tall" className="mt-6" onClick={() => { setProblem(""); setDraft({ id: null, text: "", validUntil: "" }); }}>Etwas merken</Button>
      <Group title="Von dir festgehalten" empty="Noch nichts. Zum Beispiel: „Im Büro trage ich nie Shorts.“">{entries.filter((e) => e.confirmed && !e.validUntil).map(entry)}</Group>
      <Group title="Vorübergehend">{entries.filter((e) => e.confirmed && e.validUntil).map(entry)}</Group>
      <Group title="Stimmt das?">{[...entries.filter((e) => !e.confirmed).map(guess), ...learned.filter(isOpen).map(preference)]}</Group>
      <Group title="Aus deinem Feedback" empty={learned.length ? undefined : "Noch nichts. Gelernt wird nur, wenn du bei einem Look einen Grund angibst. „Heute nicht“ zählt nur für den Tag."}>{learned.filter((l) => !isOpen(l)).map(preference)}</Group>
      <Group title="Nicht mehr nachfragen">{ignored.map((i) => <Row key={i.id} text={i.label} off={false} note="Kommt im Wardrobe Check nicht mehr vor">{act("Wieder fragen", () => forgetIgnoredAction(i.id))}</Row>)}</Group>
      <section className="mt-10 border-t border-line pt-6">
        <Toggle label="Aus meinem Feedback lernen" hint="Ausgeschaltet kommt nichts Neues dazu. Was schon da ist, zählt weiter." checked={learning} onChange={(on) => run(() => setLearningAction(on))} />
        {entries.length + learned.length + ignored.length > 0 && <Button look="plain" className="-ml-4 mt-4 text-error" onClick={() => { setProblem(""); setAsking(true); }}>Alles vergessen</Button>}
      </section>

      <Sheet open={draft !== null} onOpenChange={(on) => { if (!on) setDraft(null); }} title={draft?.id ? "Eintrag ändern" : "Etwas merken"}
        footer={<Button look="primary" size="tall" className="w-full" busy={busy} disabled={busy || !draft?.text.trim()} onClick={() => run(() => saveMemoryAction({ id: draft!.id, text: draft!.text, validUntil: draft!.validUntil || null }), () => setDraft(null))}>Speichern</Button>}>
        {draft && (
          <div className="space-y-5">
            <Field label="Was soll Noise AI wissen?"><Area value={draft.text} maxLength={300} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></Field>
            <Field label="Gilt bis" hint="Leer lassen, wenn es dauerhaft gilt."><Input type="date" min={today} value={draft.validUntil} onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })} /></Field>
            {problem && <Message tone="error">{problem}</Message>}
          </div>
        )}
      </Sheet>
      <Sheet open={asking} onOpenChange={setAsking} title="Alles vergessen?" description="Alle Einträge, alles Gelernte, dein Gespräch mit Noise AI und deine Antworten aus dem Wardrobe Check verschwinden. Dein Stilprofil und dein Closet bleiben."
        footer={<div className="flex gap-3"><Button className="flex-1" onClick={() => setAsking(false)}>Behalten</Button><Button look="danger" className="flex-1" busy={busy} disabled={busy} onClick={() => run(resetMemoryAction, () => setAsking(false))}>Vergessen</Button></div>}>
        {problem && <Message tone="error">{problem}</Message>}
      </Sheet>
    </>
  );
}
