/** Free of imports so that client components can use the codes. The sentences are in messages/<locale>/aiErrors.json. */
export const AI_ERROR_CODES = [
  "not_configured", "invalid_url", "blocked_address", "unauthorized", "model_not_found", "images_unsupported", "timeout", "rate_limited",
  "unreachable", "invalid_output", "provider_error", "search_unsupported", "edit_unsupported", "limit_reached",
  "plan_limit", "plan_not_eligible", "plan_sign_in",
] as const;
export type AiErrorCode = (typeof AI_ERROR_CODES)[number];

/** Values of items.analysis_error: the provider codes plus what only a background job can run into. */
export type AnalysisErrorCode = AiErrorCode | "photo_missing" | "interrupted";

/**
 * Carries a code and nothing else, deliberately without `cause`: SDK errors hold the prompt, the photo and the
 * response body, and would end up in a log.
 */
export class AiError extends Error {
  override readonly name = "AiError";
  constructor(readonly code: AiErrorCode) {
    super(code);
  }
}
