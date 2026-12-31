"use client";
import Link from "next/link";
import { useState } from "react";
import { answerFitAction, feedbackAction, saveOutfitAction } from "@/app/actions/day";
import { Feedback } from "@/components/feedback";
import { Button, buttonStyle, Field, Input, Message, Sheet } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { DayView, LookView } from "@/lib/server/day-view";
import { FEEDBACK_REASONS, reasonLabel } from "@/lib/domain/feedback";

type Note = { tone: "ok" | "error"; text: string } | null;

export function WhySheet({ view, look, open, onOpenChange }: { view: DayView; look: LookView; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT();
  const format = useFormat();
  const ids = look.pieces.map((p) => p.id);
  const [title, setTitle] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [fit, setFit] = useState<boolean | null>(null);
  const attempt = async (work: () => Promise<{ ok: boolean; text?: string } | void>, done: string) => {
    const result = await work().catch(() => ({ ok: false, text: t("today.reasons.notSaved") }));
    setNote(result && !result.ok ? { tone: "error", text: result.text ?? t("today.reasons.notSavedShort") } : { tone: "ok", text: done });
  };
  const source = view.weatherSource;
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t("today.reasons.title")}>
      <div className="space-y-6">
        <ul className="space-y-3">
          {look.notes.reasons.map((r) => <li key={r.text}>{r.text}<span className="block text-small text-muted">{t("today.reasons.basis", { basis: r.basis })}</span></li>)}
        </ul>
        {look.notes.fitQuestion && (
          <div>
            <p>{look.notes.fitQuestion.text}</p>
            <p className="text-small text-muted">{t("today.reasons.unknown")}</p>
            <div className="mt-2 flex gap-3">
              {[true, false].map((fits) => (
                <Button key={String(fits)} aria-pressed={fit === fits} look={fit === fits ? "primary" : "quiet"} onClick={() => { setFit(fits); void attempt(() => answerFitAction(look.notes.fitQuestion!.innerId, look.notes.fitQuestion!.outerId, fits), t(fits ? "today.reasons.notedFits" : "today.reasons.notedNot")); }}>{t(fits ? "today.reasons.fits" : "today.reasons.fitsNot")}</Button>
              ))}
            </div>
          </div>
        )}
        <section>
          <h2>{t("today.reasons.weather")}</h2>
          {view.hours.length > 0 ? (
            <>
              <dl className="mt-1 space-y-1">
                {view.hours.map((h) => (
                  <div key={h.part} className="flex justify-between"><dt>{t(`today.parts.${h.part}`)}</dt><dd>{t("today.reasons.hour", { temperature: format.degrees(h.temperature), rain: String(h.rain), wind: String(h.windy) })}</dd></div>
                ))}
              </dl>
              <p className="mt-1 text-small text-muted">{source.kind === "manual" ? t("today.reasons.manual") : source.kind === "last_year" ? t("today.reasons.lastYear", { place: source.place }) : source.kind !== "forecast" ? ""
                : source.place ? t("today.reasons.forecastFor", { place: source.place, time: format.weekTime(source.fetchedAt) }) : t("today.reasons.forecast", { time: format.weekTime(source.fetchedAt) })}</p>
            </>
          ) : <p className="mt-1 text-small text-muted">{t("today.reasons.noWeather")}</p>}
        </section>
        <section>
          <h2>{t("feedback.look")}</h2>
          <div className="mt-2"><Feedback legend={t("feedback.look")} reasons={FEEDBACK_REASONS} label={(id) => reasonLabel(t, id)} done={t("feedback.lookDone")} save={(o) => feedbackAction(ids, o.verdict, o.reasons, o.note)} /></div>
        </section>
        <form className="flex items-end gap-3" onSubmit={(e) => { e.preventDefault(); void attempt(() => saveOutfitAction(ids, title, "suggestion"), t("today.reasons.savedLook")); }}>
          <div className="flex-1"><Field label={t("today.reasons.save")}><Input value={title} maxLength={80} placeholder={t("today.reasons.name")} onChange={(e) => setTitle(e.target.value)} /></Field></div>
          <Button type="submit">{t("today.reasons.remember")}</Button>
        </form>
        <Link href={`/noise?teile=${ids.join(",")}`} className={buttonStyle({ className: "w-full" })}>{t("today.reasons.talk")}</Link>
        <div aria-live="polite" className="min-h-5">{note && <Message tone={note.tone}>{note.text}</Message>}</div>
      </div>
    </Sheet>
  );
}
