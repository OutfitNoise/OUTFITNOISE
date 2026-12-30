/** Free of server imports so that the settings can name them. */
/** How a sign-in at OpenRouter ended. The sentences are under settings.ai.openrouter.results. */
export const OPENROUTER_RESULTS = ["connected", "attempt", "denied", "refused", "failed"] as const;
export type OpenRouterResult = (typeof OPENROUTER_RESULTS)[number];
/** The attempt of the browser between leaving for OpenRouter and coming back. */
export const OPENROUTER_COOKIE = "garderobe.openrouter";
