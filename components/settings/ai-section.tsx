"use client";
import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAiAction, listModelsAction, saveAiAction, testAiAction } from "@/app/actions/settings";
import { SelectOrOwn } from "@/components/select-or-own";
import { Button, Field, Input, Message, Select, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { countryName } from "@/i18n/format";
import type { AiErrorCode } from "@/lib/ai/errors";
import type { PublicAiSettings } from "@/lib/ai/credentials";
import type { ProviderOffer } from "@/lib/ai/client";
import { searchDialect } from "@/lib/ai/search-dialect";
import { docsUrl } from "@/lib/docs";
import { COUNTRY_CODES } from "@/lib/domain/product-search";

const PRESETS = [
  ["OpenAI", "https://api.openai.com/v1"], ["OpenRouter", "https://openrouter.ai/api/v1"], ["Groq", "https://api.groq.com/openai/v1"],
  ["Mistral", "https://api.mistral.ai/v1"], ["Ollama", "http://ollama:11434/v1"], ["LM Studio", "http://lmstudio:1234/v1"],
] as const;
type Country = (typeof COUNTRY_CODES)[number];
const searchOf = (s: PublicAiSettings | null) => ({ productSearch: s?.productSearch ?? true, searchUsed: s?.searchUsed ?? false, searchCountry: (s?.searchCountry ?? "DE") as Country });
type Note = { tone: "ok" | "error"; text: string };

export function AiSection({ settings, offer, tokens }: { settings: PublicAiSettings | null; offer: ProviderOffer | null; tokens: { input: number; output: number; searches: number } }) {
  const t = useT();
  const format = useFormat();
  const OFFLINE = { ok: false as const, text: t("common.offline.server") };
  const router = useRouter();
  // Loading the models already saves the form, before anybody has seen the switch for the pictures. So it starts off.
  const [draft, setDraft] = useState({ baseUrl: settings?.baseUrl ?? "", visionModel: settings?.visionModel ?? "", textModel: settings?.textModel ?? "", imageModel: settings?.imageModel ?? "", rerankEnabled: settings?.rerankEnabled ?? true, looksPhotos: settings?.looksPhotos ?? false, ...searchOf(settings) });
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState<"save" | "models" | "test" | null>(null);
  const keyStays = !!settings?.hasKey && settings.baseUrl === draft.baseUrl;
  const preset = offer && draft.baseUrl === offer.baseUrl ? "offer" : (PRESETS.find(([, url]) => url === draft.baseUrl)?.[1] ?? "own");

  async function save(): Promise<boolean> {
    const result = await saveAiAction({ ...draft, ...(apiKey ? { apiKey } : {}) }).catch(() => OFFLINE);
    if (!result.ok) { setNotes([{ tone: "error", text: result.text }]); return false; }
    setApiKey("");
    setDraft({ baseUrl: result.value.baseUrl, visionModel: result.value.visionModel, textModel: result.value.textModel, imageModel: result.value.imageModel, rerankEnabled: result.value.rerankEnabled, looksPhotos: result.value.looksPhotos, ...searchOf(result.value) });
    router.refresh();
    return true;
  }
  const run = async (what: "save" | "models" | "test", work: () => Promise<Note[]>) => {
    setBusy(what);
    setNotes([]);
    // Both checks work on what is stored, so the fields are saved first. The key never comes back to the browser.
    if (await save()) setNotes(await work());
    setBusy(null);
  };
  const loadModels = async (): Promise<Note[]> => {
    const result = await listModelsAction().catch(() => OFFLINE);
    if (!result.ok) return [{ tone: "error", text: result.text }];
    setModels(result.value);
    return [{ tone: "ok", text: t("settings.ai.modelsLoaded", { count: result.value.length }) }];
  };
  const test = async (): Promise<Note[]> => {
    const result = await testAiAction().catch(() => OFFLINE);
    if (!result.ok) return [{ tone: "error", text: result.text }];
    return (["text", "vision"] as const).map((kind) => {
      const code = result.value[kind];
      const part = t(kind === "text" ? "settings.ai.testText" : "settings.ai.testVision");
      return code === "ok" ? { tone: "ok", text: t("settings.ai.works", { part }) } : { tone: "error", text: t("settings.ai.fails", { part, reason: t(`aiErrors.${code as AiErrorCode}`) }) };
    });
  };
  const model = (field: "visionModel" | "textModel" | "imageModel", label: string, hint: string) => (
    <SelectOrOwn label={label} hint={hint} options={models.map((id) => ({ value: id, label: id }))} value={draft[field]} onChange={(id) => setDraft({ ...draft, [field]: id })} maxLength={200} empty={t("settings.ai.noModel")} own={t("settings.ai.otherModel")} />
  );
  /** The list belongs to one provider. */
  const goTo = (next: Partial<typeof draft>) => { setModels([]); setDraft({ ...draft, ...next }); };
  return (
    <section id="ki" aria-labelledby="ki-titel" className="space-y-5">
      <div>
        <h2 id="ki-titel">{t("settings.ai.title")}</h2>
        <p className="mt-1 text-small text-muted">{t("settings.ai.intro")}</p>
        <a href={docsUrl(t.locale, "ai")} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-small link">{t("settings.ai.guide")}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a>
      </div>
      <Field label={t("settings.ai.provider")}>
        <Select value={preset} onChange={(e) => {
          if (e.target.value === "offer" && offer) goTo(offer);
          else goTo({ baseUrl: e.target.value === "own" ? "" : e.target.value });
        }}>
          {offer && <option value="offer">{t("settings.ai.offer")}</option>}
          {PRESETS.map(([name, url]) => <option key={url} value={url}>{name}</option>)}
          <option value="own">{t("settings.ai.own")}</option>
        </Select>
      </Field>
      <Field label={t("settings.ai.baseUrl")}><Input type="url" inputMode="url" autoComplete="off" value={draft.baseUrl} placeholder="https://…/v1" onChange={(e) => goTo({ baseUrl: e.target.value })} /></Field>
      <Field label={t("settings.ai.apiKey")} hint={keyStays ? (settings.keyLast4 ? t("settings.ai.keySetLast4", { last4: settings.keyLast4 }) : t("settings.ai.keySet")) : settings?.hasKey ? t("settings.ai.keyGoes") : t("settings.ai.keyNew")}>
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
      </Field>
      <div className="space-y-3 border-t border-line pt-5">
        <h3>{t("settings.ai.modelsTitle")}</h3>
        <p className="text-small text-muted">{t(models.length ? "settings.ai.modelsPick" : "settings.ai.modelsText")}</p>
        <Button disabled={!draft.baseUrl || busy !== null} busy={busy === "models"} onClick={() => run("models", loadModels)}>{t(models.length ? "settings.ai.modelsAgain" : "settings.ai.models")}</Button>
      </div>
      {model("visionModel", t("settings.ai.visionModel"), t("settings.ai.visionModelHint"))}
      {model("textModel", t("settings.ai.textModel"), t("settings.ai.textModelHint"))}
      {(!draft.baseUrl || searchDialect(draft.baseUrl) || draft.imageModel) && model("imageModel", t("settings.ai.imageModel"), t("settings.ai.imageModelHint", { model: searchDialect(draft.baseUrl) === "openrouter" ? "openai/gpt-image-2.6-flare" : "gpt-image-2.6-flare" }))}
      <Toggle label={t("settings.ai.ideas")} hint={t("settings.ai.ideasHint")} checked={draft.rerankEnabled} onChange={(rerankEnabled) => setDraft({ ...draft, rerankEnabled })} />
      {draft.rerankEnabled && <Toggle label={t("settings.ai.looksPhotos")} hint={t("settings.ai.looksPhotosHint")} checked={draft.looksPhotos} onChange={(looksPhotos) => setDraft({ ...draft, looksPhotos })} />}
      <fieldset className="space-y-3 border-t border-line pt-5">
        <legend className="float-left mb-2 w-full"><h3>{t("settings.ai.search.title")}</h3></legend>
        <p className="clear-both text-small text-muted">{t("settings.ai.search.intro")} {!draft.baseUrl || searchDialect(draft.baseUrl) ? t("settings.ai.search.cost") : t("settings.ai.search.unavailable")}</p>
        <Toggle label={t("settings.ai.search.offer")} hint={t("settings.ai.search.offerHint")} checked={draft.productSearch} onChange={(productSearch) => setDraft({ ...draft, productSearch })} />
        {draft.productSearch && (
          <>
            <Toggle label={t("settings.ai.search.used")} hint={t("settings.ai.search.usedHint")} checked={draft.searchUsed} onChange={(searchUsed) => setDraft({ ...draft, searchUsed })} />
            <Field label={t("settings.ai.search.country")}><Select value={draft.searchCountry} onChange={(e) => setDraft({ ...draft, searchCountry: e.target.value as Country })}>{COUNTRY_CODES.map((code) => <option key={code} value={code}>{countryName(t.locale, code)}</option>)}</Select></Field>
          </>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button look="primary" disabled={!draft.baseUrl || busy !== null} busy={busy === "save"} onClick={() => run("save", async () => { if (!models.length) await loadModels(); return [{ tone: "ok", text: t("common.saved") }]; })}>{t("common.save")}</Button>
        <Button disabled={!draft.baseUrl || busy !== null} busy={busy === "test"} onClick={() => run("test", test)}>{t("settings.ai.test")}</Button>
        {settings && <Button look="plain" disabled={busy !== null} onClick={async () => { await deleteAiAction().catch(() => {}); setDraft({ baseUrl: "", visionModel: "", textModel: "", imageModel: "", rerankEnabled: true, looksPhotos: false, ...searchOf(null) }); setNotes([{ tone: "ok", text: t("settings.ai.removed") }]); router.refresh(); }}>{t("settings.ai.remove")}</Button>}
      </div>
      {tokens.input + tokens.output > 0 && <p className="text-small text-muted">{t(tokens.searches > 0 ? "settings.ai.usageSearches" : "settings.ai.usage", { input: format.number(tokens.input), output: format.number(tokens.output), searches: format.number(tokens.searches) })}</p>}
      <div aria-live="polite">{notes.map((n) => <Message key={n.text} tone={n.tone}>{n.text}</Message>)}</div>
    </section>
  );
}
