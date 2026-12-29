"use client";
import { useState } from "react";
import { listModelsAction, testAiAction } from "@/app/actions/settings";
import { SelectOrOwn } from "@/components/select-or-own";
import { Field, Message, Select, Toggle } from "@/components/ui";
import { useT } from "@/i18n/client";
import { countryName } from "@/i18n/format";
import type { AiAccess } from "@/lib/ai/credentials";
import type { AiErrorCode } from "@/lib/ai/errors";
import type { ModelEntry } from "@/lib/ai/tasks";
import { COUNTRY_CODES } from "@/lib/domain/product-search";

export type Note = { tone: "ok" | "error"; text: string };

/** What both ways to an AI have in common: load the models, test, and say how it went. */
export function useAiChecks(way: AiAccess, save: () => Promise<boolean>) {
  const t = useT();
  const OFFLINE = { ok: false as const, text: t("common.offline.server") };
  const [models, setModels] = useState<ModelEntry[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (what: string, work: () => Promise<Note[]>, first = save) => {
    setBusy(what);
    setNotes([]);
    // Both checks work on what is stored, so the fields are saved first. The key never comes back to the browser.
    if (await first()) setNotes(await work());
    setBusy(null);
  };
  const loadModels = async (): Promise<Note[]> => {
    const result = await listModelsAction(way).catch(() => OFFLINE);
    if (!result.ok) return [{ tone: "error", text: result.text }];
    setModels(result.value);
    return [{ tone: "ok", text: t("settings.ai.modelsLoaded", { count: result.value.length }) }];
  };
  const test = async (): Promise<Note[]> => {
    const result = await testAiAction(way).catch(() => OFFLINE);
    if (!result.ok) return [{ tone: "error", text: result.text }];
    return (["text", "vision"] as const).map((kind) => {
      const code = result.value[kind];
      const part = t(kind === "text" ? "settings.ai.testText" : "settings.ai.testVision");
      return code === "ok" ? { tone: "ok", text: t("settings.ai.works", { part }) } : { tone: "error", text: t("settings.ai.fails", { part, reason: t(`aiErrors.${code as AiErrorCode}`) }) };
    });
  };
  return { OFFLINE, models, setModels, busy, run, loadModels, test, setNotes, notes: <div aria-live="polite">{notes.map((n) => <Message key={n.text} tone={n.tone}>{n.text}</Message>)}</div> };
}

export function ModelPicker({ models, ...rest }: { label: string; hint: string; models: ModelEntry[]; value: string; onChange: (id: string) => void }) {
  const t = useT();
  return <SelectOrOwn {...rest} options={models.map(({ id, name }) => ({ value: id, label: name }))} maxLength={200} empty={t("settings.ai.noModel")} own={t("settings.ai.otherModel")} />;
}

type Allowed = { rerankEnabled: boolean; looksPhotos: boolean };
/** The looks of the day, and whether the AI sees pictures of the pieces for them. */
export function AllowedToAi({ value, onChange }: { value: Allowed; onChange: (value: Allowed) => void }) {
  const t = useT();
  const { rerankEnabled, looksPhotos } = value;
  return (
    <>
      <Toggle label={t("settings.ai.ideas")} hint={t("settings.ai.ideasHint")} checked={rerankEnabled} onChange={(on) => onChange({ rerankEnabled: on, looksPhotos })} />
      {rerankEnabled && <Toggle label={t("settings.ai.looksPhotos")} hint={t("settings.ai.looksPhotosHint")} checked={looksPhotos} onChange={(on) => onChange({ rerankEnabled, looksPhotos: on })} />}
    </>
  );
}

type Country = (typeof COUNTRY_CODES)[number];
type Search = { productSearch: boolean; searchUsed: boolean; searchCountry: Country };
/** The search as the form edits it. A country that is no longer offered falls back to the first one. */
export const searchOf = (stored: { productSearch: boolean; searchUsed: boolean; searchCountry: string } | null): Search =>
  ({ productSearch: stored?.productSearch ?? true, searchUsed: stored?.searchUsed ?? false, searchCountry: COUNTRY_CODES.find((code) => code === stored?.searchCountry) ?? COUNTRY_CODES[0] });

/** Searching for products online. `cost` says what a search takes with this way to an AI. */
export function OnlineSearch({ value: { productSearch, searchUsed, searchCountry }, cost, onChange }: { value: Search; cost: string; onChange: (value: Partial<Search>) => void }) {
  const t = useT();
  return (
    <fieldset className="space-y-3 border-t border-line pt-5">
      <legend className="float-left mb-2 w-full"><h3>{t("settings.ai.search.title")}</h3></legend>
      <p className="clear-both text-small text-muted">{t("settings.ai.search.intro")} {cost}</p>
      <Toggle label={t("settings.ai.search.offer")} hint={t("settings.ai.search.offerHint")} checked={productSearch} onChange={(on) => onChange({ productSearch: on })} />
      {productSearch && (
        <>
          <Toggle label={t("settings.ai.search.used")} hint={t("settings.ai.search.usedHint")} checked={searchUsed} onChange={(on) => onChange({ searchUsed: on })} />
          <Field label={t("settings.ai.search.country")}><Select value={searchCountry} onChange={(e) => onChange({ searchCountry: e.target.value as Country })}>{COUNTRY_CODES.map((code) => <option key={code} value={code}>{countryName(t.locale, code)}</option>)}</Select></Field>
        </>
      )}
    </fieldset>
  );
}
