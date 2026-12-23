import type { createTranslator } from "use-intl/core";
import type { Locale } from "@/i18n/config";
import type { Messages } from "@/i18n/messages";

type Translator = ReturnType<typeof createTranslator<Messages>>;
/** Looks up complete keys such as "errors.itemGone". Needs no React and no request, so workers and mails use it too. */
export type T = Translator & { locale: Locale };
export type MessageKey = Parameters<Translator>[0];

/** For keys that are put together from a stored id. The own word stays when no translation knows it. */
export const labelOr = (t: T, key: string, own: string): string => (/^[\w.–+-]+$/.test(key) && !(key.split(".").at(-1)! in {}) && t.has(key as MessageKey) ? (t as (key: string) => string)(key) : own);
