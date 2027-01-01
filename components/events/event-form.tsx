"use client";
import { useState } from "react";
import { createEventAction, updateEventAction } from "@/app/actions/events";
import { Button, Field, Input, Message, Select } from "@/components/ui";
import { useT } from "@/i18n/client";
import { addDays, OCCASION_IDS, occasionLabel, type OccasionId } from "@/lib/domain/day";
import { MAX_EVENT_NAME } from "@/lib/domain/events";
import { MAX_DAYS_AHEAD } from "@/lib/domain/trip";
import type { EventInput } from "@/lib/server/events";

/** The day stays empty, so that nobody saves one they did not choose. */
export const NEW_EVENT: EventInput = { event: "", day: "", occasion: "celebration", eveningOccasion: null, note: "" };

/** Adds an event, or changes the one on the day `from`. `itemIds`: the look to reserve for it. */
export function EventForm({ initial = NEW_EVENT, today, from, itemIds = null, onSaved }: { initial?: EventInput; today: string; from?: string; itemIds?: string[] | null; onSaved: (day: string) => void }) {
  const t = useT();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (change: Partial<EventInput>) => { setDraft({ ...draft, ...change }); setError(""); };
  async function save() {
    setBusy(true);
    setError("");
    const answer = await (from ? updateEventAction(from, draft) : createEventAction(draft, itemIds)).catch(() => null);
    // The page that comes next takes a moment, so the button stays busy until it is there.
    if (answer?.ok) return onSaved(answer.day);
    setBusy(false);
    setError(answer?.text ?? t("common.offline.inputKept"));
  }
  const occasions = OCCASION_IDS.map((id) => <option key={id} value={id}>{occasionLabel(t, id)}</option>);
  return (
    <form className="max-w-xl space-y-6" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
      {/* A name of blanks is none. */}
      <Field label={t("events.form.name")} hint={t("events.form.nameHint")}><Input required pattern=".*\S.*" maxLength={MAX_EVENT_NAME} placeholder={t("events.form.nameExample")} value={draft.event} onChange={(e) => set({ event: e.target.value })} /></Field>
      <Field label={t("events.form.day")}><Input type="date" required min={today} max={addDays(today, MAX_DAYS_AHEAD)} value={draft.day} onChange={(e) => set({ day: e.target.value })} /></Field>
      <div className="flex flex-wrap gap-4 *:min-w-0 *:flex-1 *:basis-40">
        <Field label={t("today.plan.occasion")}><Select value={draft.occasion} onChange={(e) => set({ occasion: e.target.value as OccasionId })}>{occasions}</Select></Field>
        <Field label={t("today.plan.evening")}><Select value={draft.eveningOccasion ?? ""} onChange={(e) => set({ eveningOccasion: (e.target.value || null) as OccasionId | null })}><option value="">{t("today.plan.no")}</option>{occasions}</Select></Field>
      </div>
      <Field label={t("events.form.note")}><Input maxLength={200} placeholder={t("events.form.noteExample")} value={draft.note} onChange={(e) => set({ note: e.target.value })} /></Field>
      <div>
        <Button type="submit" look="primary" size="tall" busy={busy} disabled={busy}>{t(from ? "common.save" : itemIds ? "events.form.reserve" : "events.form.submit")}</Button>
        <div aria-live="polite">{error && <Message tone="error" className="mt-3">{error}</Message>}</div>
      </div>
    </form>
  );
}
