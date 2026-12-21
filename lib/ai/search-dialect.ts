/** Free of server imports so that screens can ask too. */
export type SearchDialect = "openai" | "openrouter";

/** Only providers whose documented search and picture tools we speak. Whether the chosen model can use it shows the first search. */
export function searchDialect(baseUrl: string): SearchDialect | null {
  const host = URL.parse(baseUrl)?.hostname ?? "";
  if (/(^|\.)api\.openai\.com$/.test(host)) return "openai";
  return host === "openrouter.ai" ? "openrouter" : null;
}
export const canSearch = (ai: { baseUrl: string; textModel: string; productSearch: boolean } | null): boolean =>
  !!ai && ai.productSearch && !!ai.textModel && searchDialect(ai.baseUrl) !== null;
/** Removing backgrounds with an AI: only with a model the person has named for it. */
export const canEditPictures = (ai: { baseUrl: string; imageModel: string } | null): boolean =>
  !!ai && !!ai.imageModel && searchDialect(ai.baseUrl) !== null;
