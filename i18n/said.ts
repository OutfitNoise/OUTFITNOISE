import type { MessageKey, T } from "@/i18n/types";

/** A sentence that is kept for later: a key, so that it follows the language, or a text that the server already wrote. */
export type Said = string | { key: MessageKey; values?: Record<string, string | number> };
export const say = (t: T, said: Said): string => (typeof said === "string" ? said : (t as (key: string, values?: Record<string, string | number>) => string)(said.key, said.values));

/** Something the person has to read, thrown from code that has no translator. */
export class Told extends Error {
  constructor(readonly said: Said) { super(typeof said === "string" ? said : said.key); }
}
export const saidOf = (error: unknown, otherwise: Said): Said => (error instanceof Told ? error.said : otherwise);
