"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteAiAction, listModelsAction, saveAiAction, testAiAction } from "@/app/actions/settings";
import { Button, Field, Input, Message, Select, Toggle } from "@/components/ui";
import { AI_ERROR_MESSAGES, type AiErrorCode } from "@/lib/ai/errors";
import type { PublicAiSettings } from "@/lib/ai/credentials";
import type { ProviderOffer } from "@/lib/ai/client";
import { searchDialect } from "@/lib/ai/search-dialect";
import { COUNTRIES } from "@/lib/domain/product-search";

const PRESETS = [
  ["OpenAI", "https://api.openai.com/v1"], ["OpenRouter", "https://openrouter.ai/api/v1"], ["Groq", "https://api.groq.com/openai/v1"],
  ["Mistral", "https://api.mistral.ai/v1"], ["Ollama", "http://ollama:11434/v1"], ["LM Studio", "http://lmstudio:1234/v1"],
] as const;
const OFFLINE = { ok: false as const, text: "Keine Verbindung zum Server." };
type Country = (typeof COUNTRIES)[number][0];
const searchOf = (s: PublicAiSettings | null) => ({ productSearch: s?.productSearch ?? true, searchUsed: s?.searchUsed ?? false, searchCountry: (s?.searchCountry ?? "DE") as Country });
type Note = { tone: "ok" | "error"; text: string };

export function AiSection({ settings, offer, tokens }: { settings: PublicAiSettings | null; offer: ProviderOffer | null; tokens: { input: number; output: number; searches: number } }) {
  const router = useRouter();
  const [draft, setDraft] = useState({ baseUrl: settings?.baseUrl ?? "", visionModel: settings?.visionModel ?? "", textModel: settings?.textModel ?? "", imageModel: settings?.imageModel ?? "", rerankEnabled: settings?.rerankEnabled ?? false, ...searchOf(settings) });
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
    setDraft({ baseUrl: result.value.baseUrl, visionModel: result.value.visionModel, textModel: result.value.textModel, imageModel: result.value.imageModel, rerankEnabled: result.value.rerankEnabled, ...searchOf(result.value) });
    router.refresh();
    return true;
  }
  const run = async (what: "save" | "models" | "test", work?: () => Promise<Note[]>) => {
    setBusy(what);
    setNotes([]);
    // Both checks work on what is stored, so the fields are saved first. The key never comes back to the browser.
    if (await save()) setNotes(work ? await work() : [{ tone: "ok", text: "Gespeichert." }]);
    setBusy(null);
  };
  const loadModels = async (): Promise<Note[]> => {
    const result = await listModelsAction().catch(() => OFFLINE);
    if (!result.ok) return [{ tone: "error", text: result.text }];
    setModels(result.value);
    return [{ tone: "ok", text: `${result.value.length} Modelle geladen. Wähle eines oder schreib den Namen selbst.` }];
  };
  const test = async (): Promise<Note[]> => {
    const result = await testAiAction().catch(() => OFFLINE);
    if (!result.ok) return [{ tone: "error", text: result.text }];
    return (["text", "vision"] as const).map((kind) => {
      const code = result.value[kind];
      const name = kind === "text" ? "Text" : "Bild";
      return code === "ok" ? { tone: "ok", text: `${name}: funktioniert.` } : { tone: "error", text: `${name}: ${AI_ERROR_MESSAGES[code as AiErrorCode]}` };
    });
  };
  return (
    <section id="ki" aria-labelledby="ki-titel" className="space-y-5">
      <div>
        <h2 id="ki-titel">KI-Anbieter</h2>
        <p className="mt-1 text-small text-muted">Freiwillig. Damit liest OUTFITNOISE Farbe und Art aus Fotos und beurteilt Outfit-Fotos. Vorschläge, Tausch und Closet funktionieren ohne.</p>
      </div>
      <Field label="Anbieter">
        <Select value={preset} onChange={(e) => {
          if (e.target.value === "offer" && offer) setDraft({ ...draft, ...offer });
          else setDraft({ ...draft, baseUrl: e.target.value === "own" ? "" : e.target.value });
        }}>
          {offer && <option value="offer">Vom Betreiber bereitgestellt</option>}
          {PRESETS.map(([name, url]) => <option key={url} value={url}>{name}</option>)}
          <option value="own">Eigene Adresse</option>
        </Select>
      </Field>
      <Field label="Base-URL"><Input type="url" inputMode="url" autoComplete="off" value={draft.baseUrl} placeholder="https://…/v1" onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} /></Field>
      <Field label="API-Key" hint={keyStays ? `Gesetzt${settings.keyLast4 ? `, endet auf ${settings.keyLast4}` : ""}. Leer lassen, um ihn zu behalten.` : settings?.hasKey ? "Der bisherige Key gehört zur alten Adresse und wird gelöscht. Trage einen neuen ein." : "Wird verschlüsselt gespeichert und nie wieder angezeigt."}>
        <Input type="password" autoComplete="off" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
      </Field>
      <datalist id="modelle">{models.map((m) => <option key={m} value={m} />)}</datalist>
      <Field label="Modell für Bilder"><Input list="modelle" autoComplete="off" value={draft.visionModel} onChange={(e) => setDraft({ ...draft, visionModel: e.target.value })} /></Field>
      <Field label="Modell für Text" hint="Darf dasselbe sein."><Input list="modelle" autoComplete="off" value={draft.textModel} onChange={(e) => setDraft({ ...draft, textModel: e.target.value })} /></Field>
      {(!draft.baseUrl || searchDialect(draft.baseUrl) || draft.imageModel) && <Field label="Modell zum Freistellen" hint={`Freiwillig, nur mit OpenAI und OpenRouter. Entfernt Hintergründe, wenn du es an einem Teil verlangst. Es muss transparente Bilder erzeugen können, zum Beispiel ${searchDialect(draft.baseUrl) === "openrouter" ? "openai/gpt-image-2.6-flare" : "gpt-image-2.6-flare"}. Kostet pro Bild. Leer: keine KI bearbeitet deine Bilder.`}><Input list="modelle" autoComplete="off" value={draft.imageModel} onChange={(e) => setDraft({ ...draft, imageModel: e.target.value })} /></Field>}
      <Toggle label="Zusätzliche Outfit-Ideen" hint="Schickt Merkmale passender Teile, dein Stilprofil, deine Memory-Einträge und den Anlass an den Anbieter. Keine Fotos, keinen Ort. Die Idee kommt dazu und ersetzt keinen Vorschlag." checked={draft.rerankEnabled} onChange={(rerankEnabled) => setDraft({ ...draft, rerankEnabled })} />
      <fieldset className="space-y-3 border-t border-line pt-5">
        <legend className="float-left mb-2 w-full"><h3>Produkte online suchen</h3></legend>
        <p className="clear-both text-small text-muted">Findet die Produktseite zu Kleidung, die du schon hast. Jede Suche startest du selbst. {!draft.baseUrl || searchDialect(draft.baseUrl) ? "Web-Suchen berechnet dein Anbieter zusätzlich zu den Tokens." : "Dieser Anbieter bietet keine Web-Suche, die OUTFITNOISE nutzen kann. Das geht mit OpenAI und OpenRouter. Shop-Links gehen immer."}</p>
        <Toggle label="Online-Suche anbieten" hint="In die Suche gehen nur die Worte, die du dort siehst und ändern kannst." checked={draft.productSearch} onChange={(productSearch) => setDraft({ ...draft, productSearch })} />
        {draft.productSearch && (
          <>
            <Toggle label="Gebrauchte Angebote einbeziehen" hint="Hilft bei alten Teilen, die kein Shop mehr führt." checked={draft.searchUsed} onChange={(searchUsed) => setDraft({ ...draft, searchUsed })} />
            <Field label="Suchen in"><Select value={draft.searchCountry} onChange={(e) => setDraft({ ...draft, searchCountry: e.target.value as Country })}>{COUNTRIES.map(([code, name]) => <option key={code} value={code}>{name}</option>)}</Select></Field>
          </>
        )}
      </fieldset>
      <div className="flex flex-wrap gap-3">
        <Button look="primary" disabled={!draft.baseUrl || busy !== null} busy={busy === "save"} onClick={() => run("save")}>Speichern</Button>
        <Button disabled={!draft.baseUrl || busy !== null} busy={busy === "models"} onClick={() => run("models", loadModels)}>Modelle laden</Button>
        <Button disabled={!draft.baseUrl || busy !== null} busy={busy === "test"} onClick={() => run("test", test)}>Verbindung testen</Button>
        {settings && <Button look="plain" disabled={busy !== null} onClick={async () => { await deleteAiAction().catch(() => {}); setDraft({ baseUrl: "", visionModel: "", textModel: "", imageModel: "", rerankEnabled: false, ...searchOf(null) }); setNotes([{ tone: "ok", text: "Anbieter und Key sind gelöscht." }]); router.refresh(); }}>Entfernen</Button>}
      </div>
      {tokens.input + tokens.output > 0 && <p className="text-small text-muted">Verbraucht in den letzten 30 Tagen, wie dein Anbieter es gemeldet hat: {tokens.input.toLocaleString("de-DE")} Tokens gesendet, {tokens.output.toLocaleString("de-DE")} empfangen{tokens.searches > 0 && `, ${tokens.searches.toLocaleString("de-DE")} Web-Suchen`}. Was das kostet, steht bei deinem Anbieter.</p>}
      <div aria-live="polite">{notes.map((n) => <Message key={n.text} tone={n.tone}>{n.text}</Message>)}</div>
    </section>
  );
}
