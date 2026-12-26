"use client";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { saveFormatsAction } from "@/app/actions/settings";
import { LanguageList } from "@/components/language-switcher";
import { Button, Field, Message, Select } from "@/components/ui";
import { useT } from "@/i18n/client";
import { LOCALES } from "@/i18n/config";
import { countryName, formatterFor, REGIONS, type Formats } from "@/i18n/format";

const never = () => () => {};
/** The names of the zones come from the browser, so the server only knows the one that is set. */
const useTimeZones = (own: string) => {
  const all = useSyncExternalStore(never, () => Intl.supportedValuesOf("timeZone").join(), () => "");
  return [...new Set([own, ...all.split(",").filter(Boolean)])].sort();
};
const CHOICES = { dateOrder: ["dmy", "mdy", "ymd"], hourCycle: ["h23", "h12"], units: ["metric", "imperial"], temperature: ["celsius", "fahrenheit"] } as const;

export function LanguageSection({ formats, timeZone }: { formats: Formats; timeZone: string }) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState(formats);
  const [ownZone, setZone] = useState<string | null>(null);
  // Until the person picks one here, a new place in the other tab may bring its own.
  const zone = ownZone ?? timeZone;
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const zones = useTimeZones(zone);
  const shown = formatterFor({ locale: t.locale, formats: draft, timeZone: zone });
  const set = (key: keyof Formats, value: string) => {
    const next = { ...draft, [key]: value };
    if (!value) delete next[key];
    setDraft(next);
    setNote(null);
  };
  async function save() {
    setBusy(true);
    setNote(await saveFormatsAction(draft as Parameters<typeof saveFormatsAction>[0], zone).catch(() => ({ ok: false, text: t("common.offline.inputKept") })));
    setBusy(false);
    router.refresh();
  }
  const label = (key: keyof typeof CHOICES, value: string) =>
    key === "dateOrder" ? formatterFor({ locale: t.locale, formats: { ...draft, dateOrder: value as Formats["dateOrder"] } }).day("2026-12-31") : t(`settings.regional.${value as "h23" | "h12" | "metric" | "imperial" | "celsius" | "fahrenheit"}`);
  return (
    <section id="sprache" aria-labelledby="sprache-titel" className="space-y-5">
      <div>
        <h2 id="sprache-titel">{t("settings.regional.title")}</h2>
        <p className="mt-1 text-small text-muted">{t("settings.regional.hint")}</p>
      </div>
      <div className="overflow-clip rounded-card border border-line"><LanguageList /></div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label={t("settings.regional.region")}>
          <Select value={draft.region ?? ""} onChange={(e) => set("region", e.target.value)}>
            <option value="">{t("settings.regional.byLanguage", { region: countryName(t.locale, LOCALES[t.locale].region) })}</option>
            {REGIONS.map((code) => <option key={code} value={code}>{countryName(t.locale, code)}</option>)}
          </Select>
        </Field>
        <Field label={t("settings.regional.timeZone")} hint={t("settings.regional.timeZoneHint")}>
          <Select value={zone} onChange={(e) => { setZone(e.target.value); setNote(null); }}>{zones.map((z) => <option key={z}>{z}</option>)}</Select>
        </Field>
        {(Object.keys(CHOICES) as (keyof typeof CHOICES)[]).map((key) => (
          <Field key={key} label={t(`settings.regional.${key}`)}>
            <Select value={draft[key] ?? ""} onChange={(e) => set(key, e.target.value)}>
              <option value="">{t("settings.regional.byRegion")}</option>
              {CHOICES[key].map((value) => <option key={value} value={value}>{label(key, value)}</option>)}
            </Select>
          </Field>
        ))}
      </div>
      <p className="text-small text-muted">{t("settings.regional.example", { date: shown.day("2026-12-31"), time: shown.time(new Date("2026-12-31T17:30:00Z")), temperature: `${shown.degrees(21)} °${shown.temperatureUnit === "celsius" ? "C" : "F"}`, price: shown.price(4990) })} {t("settings.regional.currency")}</p>
      <div className="flex flex-wrap items-center gap-4">
        <Button look="primary" busy={busy} disabled={busy} onClick={save}>{t("settings.regional.save")}</Button>
        <div aria-live="polite">{note && <Message tone={note.ok ? "ok" : "error"}>{note.text}</Message>}</div>
      </div>
    </section>
  );
}
