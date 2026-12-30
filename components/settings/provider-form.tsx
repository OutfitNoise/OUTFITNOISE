"use client";
import { ArrowUpRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { connectOpenRouterAction, deleteAiAction, saveAiAction } from "@/app/actions/settings";
import { AllowedToAi, ModelPicker, OnlineSearch, searchOf, useAiChecks, type Note } from "@/components/settings/ai-parts";
import { Button, buttonStyle, Field, Input, Message, Select } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { PublicAiSettings } from "@/lib/ai/credentials";
import type { ProviderOffer } from "@/lib/ai/client";
import { searchDialect } from "@/lib/ai/search-dialect";
import type { AiSectionData } from "@/lib/server/ai-section";

const presets = (openRouter: string) => [
  ["OpenAI", "https://api.openai.com/v1"], ["OpenRouter", openRouter], ["Groq", "https://api.groq.com/openai/v1"],
  ["Mistral", "https://api.mistral.ai/v1"], ["Ollama", "http://ollama:11434/v1"], ["LM Studio", "http://lmstudio:1234/v1"],
] as const;
// Loading the models already saves the form, before anybody has seen the switch for the pictures. So it starts off.
const draftOf = (s: PublicAiSettings | null) => ({ baseUrl: s?.baseUrl ?? "", visionModel: s?.visionModel ?? "", textModel: s?.textModel ?? "", imageModel: s?.imageModel ?? "", rerankEnabled: s?.rerankEnabled ?? true, looksPhotos: s?.looksPhotos ?? false, ...searchOf(s) });

/** A provider with its address and key. */
export function ProviderForm({ settings, offer, openRouter, start }: { settings: PublicAiSettings | null; offer: ProviderOffer | null; openRouter: AiSectionData["openRouter"]; start: boolean }) {
  const t = useT();
  const router = useRouter();
  const [draft, setDraft] = useState(draftOf(settings));
  const [apiKey, setApiKey] = useState("");
  const { OFFLINE, models, setModels, busy, notes, setNotes, run, loadModels, test } = useAiChecks("key", save);
  const PRESETS = presets(openRouter.baseUrl);
  const keyStays = !!settings?.hasKey && settings.baseUrl === draft.baseUrl;
  const preset = offer && draft.baseUrl === offer.baseUrl ? "offer" : (PRESETS.find(([, url]) => url === draft.baseUrl)?.[1] ?? "own");

  async function save(): Promise<boolean> {
    const result = await saveAiAction({ ...draft, ...(apiKey ? { apiKey } : {}) }).catch(() => OFFLINE);
    if (!result.ok) { setNotes([{ tone: "error", text: result.text }]); return false; }
    setApiKey("");
    setDraft(draftOf(result.value));
    router.refresh();
    return true;
  }
  const model = (field: "visionModel" | "textModel" | "imageModel", label: string, hint: string) => (
    <ModelPicker label={label} hint={hint} models={models} value={draft[field]} onChange={(id) => setDraft({ ...draft, [field]: id })} />
  );
  /** The list belongs to one provider. */
  const goTo = (next: Partial<typeof draft>) => { setModels([]); setDraft({ ...draft, ...next }); };
  return (
    <>
      {openRouter.result && <Message tone={openRouter.result === "connected" ? "ok" : "error"}>{t(`settings.ai.openrouter.results.${openRouter.result}`)}</Message>}
      <Field label={t("settings.ai.provider")} hint={settings || draft.baseUrl === openRouter.baseUrl ? undefined : t("settings.ai.openrouter.hint")}>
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
      {draft.baseUrl === openRouter.baseUrl && <OpenRouterSignIn comesBack={openRouter.comesBack} start={start} replaces={!!settings?.hasKey} onConnect={(connected) => { setModels([]); setDraft(draftOf(connected)); router.refresh(); }} />}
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
      <AllowedToAi value={draft} onChange={(allowed) => setDraft({ ...draft, ...allowed })} />
      <OnlineSearch value={draft} cost={t(!draft.baseUrl || searchDialect(draft.baseUrl) ? "settings.ai.search.cost" : "settings.ai.search.unavailable")} onChange={(search) => setDraft({ ...draft, ...search })} />
      <div className="flex flex-wrap gap-3">
        <Button look="primary" disabled={!draft.baseUrl || busy !== null} busy={busy === "save"} onClick={() => run("save", async () => { if (!models.length) await loadModels(); return [{ tone: "ok", text: t("common.saved") }]; })}>{t("common.save")}</Button>
        <Button disabled={!draft.baseUrl || busy !== null} busy={busy === "test"} onClick={() => run("test", test)}>{t("settings.ai.test")}</Button>
        {settings && <Button look="plain" disabled={busy !== null} onClick={async () => { await deleteAiAction().catch(() => {}); setDraft(draftOf(null)); setNotes([{ tone: "ok", text: t("settings.ai.removed") }]); router.refresh(); }}>{t("settings.ai.remove")}</Button>}
      </div>
      {notes}
    </>
  );
}

/** A key without copying one. Where OpenRouter cannot lead back to this address, it shows a code that the person brings along. */
function OpenRouterSignIn({ comesBack, start, replaces, onConnect }: { comesBack: boolean; start: boolean; /** A key is stored already. */ replaces: boolean; onConnect: (settings: PublicAiSettings) => void }) {
  const t = useT();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note | null>(null);
  const connect = async () => {
    setBusy(true);
    setNote(null);
    const result = await connectOpenRouterAction(code).catch(() => ({ ok: false as const, text: t("common.offline.server") }));
    setBusy(false);
    if (!result.ok) return setNote({ tone: "error", text: result.text });
    setCode("");
    setNote({ tone: "ok", text: t("settings.ai.openrouter.results.connected") });
    onConnect(result.value);
  };
  return (
    <div className="space-y-3 border-y border-line py-5">
      <h3>{t("settings.ai.openrouter.title")}</h3>
      <p className="text-small text-muted">{t("settings.ai.openrouter.text")}{replaces && ` ${t("settings.ai.openrouter.replaces")}`}</p>
      <a href={`/api/openrouter/start${start ? "?start" : ""}`} {...(!comesBack && { target: "_blank", rel: "noopener" })} className={buttonStyle({})}>{t("settings.ai.openrouter.signIn")}<ArrowUpRight aria-hidden className="size-4 shrink-0" /></a>
      {!comesBack && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void connect(); }}>
          <Field label={t("settings.ai.openrouter.code")} hint={t("settings.ai.openrouter.codeHint")}>
            <Input autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={2000} value={code} onChange={(e) => setCode(e.target.value)} />
          </Field>
          <Button type="submit" disabled={!code.trim() || busy} busy={busy}>{t("settings.ai.openrouter.connect")}</Button>
        </form>
      )}
      <div aria-live="polite">{note && <Message tone={note.tone}>{note.text}</Message>}</div>
    </div>
  );
}
