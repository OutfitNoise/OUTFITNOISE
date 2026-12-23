"use client";
import { useState } from "react";
import { Button, Choice, Field, Input, Select, Sheet, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { OCCASION_IDS, occasionLabel, type OccasionId } from "@/lib/domain/day";
import type { DayView } from "@/lib/server/day-view";

const PARTS = ["morning", "midday", "evening"] as const;
export type PlanDraft = {
  occasion: OccasionId; eveningOccasion: OccasionId | null; note: string;
  manualWeather: { morning: number; midday: number; evening: number; rain: boolean; wind: boolean } | null; pinnedItemId: string | null;
};

export function PlanSheet({ view, open, onOpenChange, onSave }: { view: DayView; open: boolean; onOpenChange: (open: boolean) => void; onSave: (draft: PlanDraft) => void }) {
  const t = useT();
  const format = useFormat();
  const occasions = OCCASION_IDS.map((value) => ({ value, label: occasionLabel(t, value) }));
  // Shown and typed in the unit of the person, stored in Celsius.
  const at = (part: string, fallback: number) => format.degrees(view.hours.find((h) => h.part === part)?.temperature ?? fallback);
  const [coldest, hottest] = [format.degrees(-40), format.degrees(50)];
  const inCelsius = () => ({ ...weather, ...Object.fromEntries(PARTS.map((part) => [part, format.toCelsius(weather[part])])) });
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
      open={open} onOpenChange={onOpenChange} title={t("today.plan.title")}
      footer={<Button look="primary" size="tall" className="w-full" onClick={() => onSave({ occasion, eveningOccasion: evening, note, manualWeather: manual ? inCelsius() : null, pinnedItemId: pinned?.id ?? null })}>{t("today.plan.show")}</Button>}
    >
      <div className="space-y-6">
        <Choice legend={t("today.plan.occasion")} options={occasions} value={occasion} onChange={setOccasion} />
        <Field label={t("today.plan.evening")}>
          <Select value={evening ?? ""} onChange={(e) => setEvening((e.target.value || null) as OccasionId | null)}>
            <option value="">{t("today.plan.no")}</option>
            {occasions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </Select>
        </Field>
        {pinned ? (
          <div className="flex items-center justify-between gap-3">
            <p><span className="block text-small text-muted">{t("today.look.pinned")}</span>{pinned.label}</p>
            <Button size="small" onClick={() => setPinned(null)}>{t("today.plan.unpin")}</Button>
          </div>
        ) : <p className="text-small text-muted">{t("today.plan.pinHint")}</p>}
        <div>
          <Toggle label={t("today.plan.manual")} checked={manual} onChange={setManual} />
          {manual && (
            <div className="mt-2 space-y-2">
              <div className="grid grid-cols-3 gap-3">
                {PARTS.map((part) => (
                  <Field key={part} label={`${t(`today.parts.${part}`)} °${format.temperatureUnit === "celsius" ? "C" : "F"}`}>
                    <Input type="number" inputMode="numeric" min={coldest} max={hottest} value={weather[part]} onChange={(e) => setWeather({ ...weather, [part]: Math.max(coldest, Math.min(hottest, Number(e.target.value))) })} />
                  </Field>
                ))}
              </div>
              <Toggle label={t("today.plan.rain")} checked={weather.rain} onChange={(rain) => setWeather({ ...weather, rain })} />
              <Toggle label={t("today.plan.wind")} checked={weather.wind} onChange={(wind) => setWeather({ ...weather, wind })} />
            </div>
          )}
        </div>
        <Field label={t("today.plan.note")} hint={t("today.plan.noteHint")}>
          <Input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Sheet>
  );
}
