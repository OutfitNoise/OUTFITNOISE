/** Free of imports so that client components can show the messages. */
export const AI_ERROR_MESSAGES = {
  not_configured: "Es ist noch kein KI-Anbieter mit passendem Modell eingerichtet. Ergänze ihn in den Einstellungen.",
  invalid_url:
    "Diese Anbieter-Adresse ist nicht verwendbar. Trage die vollständige https-Adresse der API ein, ohne Zugangsdaten, Parameter oder Weiterleitung, zum Beispiel https://api.openai.com/v1.",
  blocked_address:
    "Diese Adresse liegt in einem gesperrten Netz. Nutze eine öffentliche Adresse oder lass den Betreiber das private Ziel in AI_ALLOWED_PRIVATE_HOSTS freigeben.",
  unauthorized: "Der API-Key fehlt oder wird nicht akzeptiert. Trage ihn in den Einstellungen neu ein.",
  model_not_found: "Der Anbieter kennt dieses Modell oder diese Adresse nicht. Prüfe Modellname und Base-URL.",
  images_unsupported: "Dieses Modell verarbeitet keine Bilder. Wähle in den Einstellungen ein Vision-Modell.",
  timeout: "Der Anbieter hat nicht rechtzeitig geantwortet. Versuch es erneut oder wähle ein schnelleres Modell.",
  rate_limited:
    "Beim Anbieter ist das Limit oder Guthaben ausgeschöpft. Warte kurz oder prüfe dein Konto beim Anbieter.",
  unreachable: "Der Anbieter ist nicht erreichbar. Prüfe die Base-URL und ob der Dienst läuft.",
  invalid_output: "Die Antwort des Modells war nicht verwertbar. Versuch es erneut oder wähle ein anderes Modell.",
  provider_error: "Der Anbieter hat die Anfrage mit einem Fehler beendet. Versuch es später erneut.",
  search_unsupported: "Dieses Modell oder dieser Anbieter sucht nicht im Web. Das geht mit OpenAI oder OpenRouter und einem Textmodell, das Werkzeuge nutzen kann. Mit einem Shop-Link geht es auch so.",
  edit_unsupported: "Dieses Modell stellt keine Bilder frei. Trage in den Einstellungen ein Bildmodell ein, das transparente Hintergründe kann.",
  limit_reached: "Das Limit für KI-Anfragen in OUTFITNOISE ist erreicht. Nach Ablauf der Stunde oder des Tages geht es weiter.",
} as const;

export type AiErrorCode = keyof typeof AI_ERROR_MESSAGES;

/** Values of items.analysis_error: the provider codes plus what only a background job can run into. */
export const ANALYSIS_ERROR_MESSAGES = {
  ...AI_ERROR_MESSAGES,
  photo_missing: "Zu diesem Teil gibt es kein lesbares Foto. Lade ein neues hoch.",
  interrupted: "Die Analyse wurde unterbrochen. Starte sie erneut.",
} as const;
export type AnalysisErrorCode = keyof typeof ANALYSIS_ERROR_MESSAGES;

/**
 * Carries a code and its fixed message, deliberately without `cause`: SDK errors hold the prompt, the photo and the
 * response body, and would end up in a log.
 */
export class AiError extends Error {
  override readonly name = "AiError";
  constructor(readonly code: AiErrorCode) {
    super(AI_ERROR_MESSAGES[code]);
  }
}
