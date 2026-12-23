"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { changeLearnedAction, changeMemoryAction, resetMemoryAction, saveMemoryAction, setLearningAction } from "@/app/actions/style";
import { forgetIgnoredAction } from "@/app/actions/rating";
import { Area, Button, Field, Input, Message, Sheet, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";

type Entry = { id: string; text: string; validUntil: string | null; muted: boolean; confirmed: boolean };
type Learned = { key: string; text: string; weight: number; evidence: number; confirmed: boolean; muted: boolean };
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
  const t = useT();
  const { day } = useFormat();
  const router = useRouter();
  const [busy, start] = useTransition();
  const [draft, setDraft] = useState<{ id: string | null; text: string; validUntil: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState("");
  const run = (work: () => Promise<{ ok: boolean; text?: string } | void>, done?: () => void) => start(async () => {
    const result = (await work().catch(() => ({ ok: false, text: t("common.offline.unchanged") }))) ?? { ok: true };
    setProblem(result.ok ? "" : (result.text ?? t("common.failed")));
    if (result.ok) done?.();
    router.refresh();
  });
  const act = (label: string, work: () => Promise<void>) => <Button size="small" look="plain" disabled={busy} onClick={() => run(work)}>{label}</Button>;

  const entry = (e: Entry) => {
    const over = e.validUntil !== null && e.validUntil < today;
    const about = e.validUntil ? t(over ? "settings.memory.expiredOn" : "settings.memory.validUntil", { date: day(e.validUntil) }) : t("settings.memory.kept");
    return (
      <Row key={e.id} text={e.text} off={e.muted || over} note={e.muted ? t("settings.memory.off", { note: about }) : about}>
        <Button size="small" look="plain" disabled={busy} onClick={() => { setProblem(""); setDraft({ id: e.id, text: e.text, validUntil: e.validUntil ?? "" }); }}>{t("common.change")}</Button>
        {act(e.muted ? t("settings.memory.turnOn") : t("settings.memory.turnOff"), () => changeMemoryAction(e.id, e.muted ? "unmute" : "mute"))}
        {act(t("common.delete"), () => changeMemoryAction(e.id, "delete"))}
      </Row>
    );
  };
  const guess = (e: Entry) => (
    <Row key={e.id} text={e.text} off={false} note={t("settings.memory.guess")}>
      {act(t("settings.memory.right"), () => changeMemoryAction(e.id, "confirm"))}
      {act(t("settings.memory.no"), () => changeMemoryAction(e.id, "delete"))}
    </Row>
  );
  const preference = (l: Learned) => {
    const about = l.confirmed ? t("settings.memory.confirmed") : t("settings.memory.said", { count: l.evidence });
    return (
    <Row key={l.key} text={l.text} off={l.muted} note={l.muted ? t("settings.memory.pausedNote", { note: about }) : about}>
      {isOpen(l) && act(t("settings.memory.right"), () => changeLearnedAction(l.key, "confirm"))}
      {act(l.muted ? t("settings.memory.useAgain") : t("settings.memory.wrong"), () => changeLearnedAction(l.key, l.muted ? "unmute" : "mute"))}
      {act(t("common.delete"), () => changeLearnedAction(l.key, "delete"))}
    </Row>
    );
  };
  return (
    <>
      <div aria-live="polite">{problem && !draft && !asking && <Message tone="error" className="mt-4">{problem}</Message>}</div>
      <Button look="primary" size="tall" className="mt-6" onClick={() => { setProblem(""); setDraft({ id: null, text: "", validUntil: "" }); }}>{t("settings.memory.remember")}</Button>
      <Group title={t("settings.memory.kept")} empty={t("settings.memory.keptEmpty")}>{entries.filter((e) => e.confirmed && !e.validUntil).map(entry)}</Group>
      <Group title={t("settings.memory.temporary")}>{entries.filter((e) => e.confirmed && e.validUntil).map(entry)}</Group>
      <Group title={t("settings.memory.open")}>{[...entries.filter((e) => !e.confirmed).map(guess), ...learned.filter(isOpen).map(preference)]}</Group>
      <Group title={t("settings.memory.learned")} empty={learned.length ? undefined : t("settings.memory.learnedEmpty")}>{learned.filter((l) => !isOpen(l)).map(preference)}</Group>
      <Group title={t("settings.memory.ignored")}>{ignored.map((i) => <Row key={i.id} text={i.label} off={false} note={t("settings.memory.ignoredNote")}>{act(t("settings.memory.askAgain"), () => forgetIgnoredAction(i.id))}</Row>)}</Group>
      <section className="mt-10 border-t border-line pt-6">
        <Toggle label={t("settings.memory.learning")} hint={t("settings.memory.learningHint")} checked={learning} onChange={(on) => run(() => setLearningAction(on))} />
        {entries.length + learned.length + ignored.length > 0 && <Button look="plain" className="-ml-4 mt-4 text-error" onClick={() => { setProblem(""); setAsking(true); }}>{t("settings.memory.forgetAll")}</Button>}
      </section>

      <Sheet open={draft !== null} onOpenChange={(on) => { if (!on) setDraft(null); }} title={draft?.id ? t("settings.memory.edit") : t("settings.memory.remember")}
        footer={<Button look="primary" size="tall" className="w-full" busy={busy} disabled={busy || !draft?.text.trim()} onClick={() => run(() => saveMemoryAction({ id: draft!.id, text: draft!.text, validUntil: draft!.validUntil || null }), () => setDraft(null))}>{t("common.save")}</Button>}>
        {draft && (
          <div className="space-y-5">
            <Field label={t("settings.memory.what")}><Area value={draft.text} maxLength={300} onChange={(e) => setDraft({ ...draft, text: e.target.value })} /></Field>
            <Field label={t("settings.memory.until")} hint={t("settings.memory.untilHint")}><Input type="date" min={today} value={draft.validUntil} onChange={(e) => setDraft({ ...draft, validUntil: e.target.value })} /></Field>
            {problem && <Message tone="error">{problem}</Message>}
          </div>
        )}
      </Sheet>
      <Sheet open={asking} onOpenChange={setAsking} title={t("settings.memory.forgetTitle")} description={t("settings.memory.forgetText")}
        footer={<div className="flex gap-3"><Button className="flex-1" onClick={() => setAsking(false)}>{t("common.keep")}</Button><Button look="danger" className="flex-1" busy={busy} disabled={busy} onClick={() => run(resetMemoryAction, () => setAsking(false))}>{t("settings.memory.forget")}</Button></div>}>
        {problem && <Message tone="error">{problem}</Message>}
      </Sheet>
    </>
  );
}
