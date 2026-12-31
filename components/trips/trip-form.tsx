"use client";
import { useState } from "react";
import { createTripAction, updateTripAction } from "@/app/actions/trips";
import { PlaceSearch } from "@/components/place-search";
import { Button, Choice, Field, Input, Message, Select, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { addDays, daysBetween, OCCASION_IDS, occasionLabel, type OccasionId } from "@/lib/domain/day";
import { BAG_IDS, BAGS, MAX_DAYS_AHEAD, MAX_TRIP_DAYS } from "@/lib/domain/trip";
import type { TripInput } from "@/lib/server/trips";

export type TripDraft = Omit<TripInput, "place"> & { place: TripInput["place"] | null };
/** A week that starts in a week. The usual week at home says nothing about a journey, so most days are casual. */
export const newDraft = (today: string): TripDraft => ({ place: null, firstDay: addDays(today, 7), lastDay: addDays(today, 13), bag: "cabin", washes: false, occasion: "casual" });

/** Creates a journey, or changes the one with this id. Saving packs the bag at once. */
export function TripForm({ initial, today, trip, onSaved }: { initial: TripDraft; today: string; trip?: { id: string; hasBegun: boolean }; onSaved: (id: string) => void }) {
  const t = useT();
  const format = useFormat();
  const [draft, setDraft] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (change: Partial<TripDraft>) => { setDraft({ ...draft, ...change }); setError(""); };
  /** The last day moves along, so that the journey keeps its length. An empty field is a date that is still being typed. */
  const setFirst = (firstDay: string) => set({ firstDay, ...(firstDay && draft.firstDay && draft.lastDay && { lastDay: addDays(firstDay, Math.max(0, daysBetween(draft.firstDay, draft.lastDay))) }) });
  async function save() {
    const { place } = draft;
    if (!place) return setError(t("trips.form.needsPlace"));
    setBusy(true);
    setError("");
    const input = { ...draft, place };
    const answer = await (trip ? updateTripAction(trip.id, input) : createTripAction(input)).catch(() => null);
    // The page that comes next takes a moment, so the button stays busy until it is there.
    if (answer?.ok) return onSaved(answer.id);
    setBusy(false);
    setError(answer?.text ?? t("common.offline.inputKept"));
  }
  return (
    <form className="max-w-xl space-y-6" onSubmit={(e) => { e.preventDefault(); if (!busy) void save(); }}>
      <div>
        <p className="text-small font-medium text-secondary">{t("trips.form.place")}</p>
        {draft.place
          ? <div className="flex flex-wrap items-center gap-3"><p className="min-w-0 flex-1 basis-40 break-words">{draft.place.name}</p><Button size="small" onClick={() => set({ place: null })}>{t("common.change")}</Button></div>
          : <PlaceSearch onPick={({ name, latitude, longitude }) => set({ place: { name, latitude, longitude } })} />}
        <p className="mt-1 text-small text-muted">{t.rich("trips.form.privacy", { link: (text) => <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" className="link inline-flex py-1">{text}</a> })}</p>
      </div>
      <div>
        <div className="flex flex-wrap gap-4 *:min-w-0 *:flex-1 *:basis-40">
          <Field label={t("trips.form.firstDay")}><Input type="date" required disabled={trip?.hasBegun} min={trip?.hasBegun ? undefined : today} max={addDays(today, MAX_DAYS_AHEAD)} value={draft.firstDay} onChange={(e) => setFirst(e.target.value)} /></Field>
          <Field label={t("trips.form.lastDay")}><Input type="date" required min={draft.firstDay > today ? draft.firstDay : today} max={draft.firstDay ? addDays(draft.firstDay, MAX_TRIP_DAYS - 1) : undefined} value={draft.lastDay} onChange={(e) => set({ lastDay: e.target.value })} /></Field>
        </div>
        <p className="mt-1 text-small text-muted">{t("trips.form.days", { days: MAX_TRIP_DAYS })}</p>
      </div>
      <Field label={t("trips.form.occasion")} hint={t("trips.form.occasionHint")}>
        <Select value={draft.occasion} onChange={(e) => set({ occasion: e.target.value as OccasionId })}>{OCCASION_IDS.map((id) => <option key={id} value={id}>{occasionLabel(t, id)}</option>)}</Select>
      </Field>
      <Choice legend={t("trips.form.bag")} hint={t("trips.form.bagHint")} options={BAG_IDS.map((value) => ({ value, label: t(`trips.bags.${value}`, { litres: format.number(BAGS[value]) }) }))} value={draft.bag} onChange={(bag) => set({ bag })} />
      <Toggle label={t("trips.form.washes")} hint={t("trips.form.washesHint")} checked={draft.washes} onChange={(washes) => set({ washes })} />
      <div>
        <Button type="submit" look="primary" size="tall" busy={busy} disabled={busy}>{t("trips.form.submit")}</Button>
        <div aria-live="polite" className="mt-3 min-h-6">{busy && <p className="text-small text-muted">{t("trips.form.packing")}</p>}{error && <Message tone="error">{error}</Message>}</div>
      </div>
    </form>
  );
}
