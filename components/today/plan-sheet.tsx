"use client";
import { useState } from "react";
import { Button, Choice, Field, Input, Select, Sheet, Toggle } from "@/components/ui";
import { OCCASIONS, type OccasionId } from "@/lib/domain/day";
import type { DayView } from "@/lib/server/day-view";

const occasions = Object.entries(OCCASIONS).map(([value, { label }]) => ({ value: value as OccasionId, label }));
export type PlanDraft = {
  occasion: OccasionId; eveningOccasion: OccasionId | null; note: string;
  manualWeather: { morning: number; midday: number; evening: number; rain: boolean; wind: boolean } | null; pinnedItemId: string | null;
};

export function PlanSheet({ view, open, onOpenChange, onSave }: { view: DayView; open: boolean; onOpenChange: (open: boolean) => void; onSave: (draft: PlanDraft) => void }) {
  const at = (part: string, fallback: number) => Math.round(view.hours.find((h) => h.part === part)?.temperature ?? fallback);
  const [occasion, setOccasion] = useState(view.occasion);
  const [evening, setEvening] = useState(view.eveningOccasion);
  const [note, setNote] = useState(view.note);
  const [manual, setManual] = useState(view.weatherSource.kind === "manual");
  const [pinned, setPinned] = useState(view.pinned);
  const [weather, setWeather] = useState({
    morning: at("morning", 10), midday: at("midday", 15), evening: at("evening", 12), rain: view.hours.some((h) => h.rain), wind: view.hours.some((h) => h.windy),
  });
  return (
    <Sheet
      open={open} onOpenChange={onOpenChange} title="Was hast du vor?"
      footer={<Button look="primary" size="tall" className="w-full" onClick={() => onSave({ occasion, eveningOccasion: evening, note, manualWeather: manual ? weather : null, pinnedItemId: pinned?.id ?? null })}>Vorschläge zeigen</Button>}
    >
      <div className="space-y-6">
        <Choice legend="Anlass" options={occasions} value={occasion} onChange={setOccasion} />
        <Field label="Abends direkt weiter">
          <Select value={evening ?? ""} onChange={(e) => setEvening((e.target.value || null) as OccasionId | null)}>
            <option value="">Nein</option>
            {occasions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        {pinned ? (
          <div className="flex items-center justify-between gap-3">
            <p><span className="block text-small text-muted">Gesetzt</span>{pinned.label}</p>
            <Button size="small" onClick={() => setPinned(null)}>Lösen</Button>
          </div>
        ) : <p className="text-small text-muted">Willst du ein bestimmtes Teil tragen? Öffne es im Schrank und wähle „Heute damit“.</p>}
        <div>
          <Toggle label="Wetter selbst angeben" checked={manual} onChange={setManual} />
          {manual && (
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-3 gap-3">
                {([["morning", "Morgens"], ["midday", "Mittags"], ["evening", "Abends"]] as const).map(([part, label]) => (
                  <Field key={part} label={`${label} °C`}>
                    <Input type="number" inputMode="numeric" min={-40} max={50} value={weather[part]} onChange={(e) => setWeather({ ...weather, [part]: Math.max(-40, Math.min(50, Number(e.target.value))) })} />
                  </Field>
                ))}
              </div>
              <Toggle label="Es regnet" checked={weather.rain} onChange={(rain) => setWeather({ ...weather, rain })} />
              <Toggle label="Es ist windig" checked={weather.wind} onChange={(wind) => setWeather({ ...weather, wind })} />
            </div>
          )}
        </div>
        <Field label="Notiz zum Tag" hint="Wird nur an deinen KI-Anbieter geschickt, wenn du dort zusätzliche Ideen eingeschaltet hast.">
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}
