"use client";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { Button, Field, Input, Message } from "@/components/ui";
import { useT } from "@/i18n/client";

export type Opinion<R extends string> = { verdict: 1 | -1; reasons: R[]; note: string };

/** Yes or no, then reasons and an own sentence, both optional. Every tap is saved at once. */
export function Feedback<R extends string>({ legend, reasons, label, initial = null, done, save }: {
  legend: string; reasons: Record<R, { verdict: 1 | -1 }>; label: (reason: R) => string; initial?: Opinion<R> | null; /** Shown after saving. */ done: string;
  save: (opinion: Opinion<R>) => Promise<{ ok: boolean; text?: string }>;
}) {
  const t = useT();
  const [opinion, setOpinion] = useState(initial);
  const [note, setNote] = useState(initial?.note ?? "");
  const [answer, setAnswer] = useState<{ ok: boolean; text: string } | null>(null);
  async function say(next: Opinion<R>) {
    setOpinion(next);
    const result = await save(next).catch(() => ({ ok: false, text: t("feedback.offline") }));
    setAnswer({ ok: result.ok, text: result.ok ? done : (result.text ?? t("feedback.notSaved")) });
  }
  const verdict = (value: 1 | -1) => ({ "aria-pressed": opinion?.verdict === value, onClick: () => void say({ verdict: value, reasons: [], note }) });
  return (
    <div className="space-y-4">
      <div role="group" aria-label={legend} className="flex flex-wrap gap-3">
        <Button {...verdict(1)}><ThumbsUp aria-hidden className="size-5" />{t("feedback.like")}</Button>
        <Button {...verdict(-1)}><ThumbsDown aria-hidden className="size-5" />{t("feedback.dislike")}</Button>
      </div>
      {opinion && (
        <>
          <fieldset>
            <legend className="text-small text-muted">{t("feedback.why")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {(Object.keys(reasons) as R[]).filter((key) => reasons[key].verdict === opinion.verdict).map((key) => {
                const on = opinion.reasons.includes(key);
                return <Button key={key} size="small" aria-pressed={on} onClick={() => void say({ ...opinion, note, reasons: on ? opinion.reasons.filter((r) => r !== key) : [...opinion.reasons, key] })}>{label(key)}</Button>;
              })}
            </div>
          </fieldset>
          <form className="flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); void say({ ...opinion, note }); }}>
            <div className="min-w-0 flex-1"><Field label={t("feedback.own")}><Input value={note} maxLength={300} placeholder={t("feedback.example")} onChange={(e) => setNote(e.target.value)} /></Field></div>
            <Button type="submit" disabled={note.trim() === opinion.note.trim()}>{t("feedback.send")}</Button>
          </form>
        </>
      )}
      <div aria-live="polite">{answer && <Message tone={answer.ok ? "ok" : "error"}>{answer.text}</Message>}</div>
    </div>
  );
}
