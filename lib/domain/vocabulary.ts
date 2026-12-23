import { LOCALE_LIST } from "@/i18n/config";
import { TRANSLATIONS } from "@/i18n/messages";
import type { VocabularyKind } from "@/lib/domain/words";

/** From words of any language to the ids that are stored, for the server. Browsers only need `wordFor`. */
const KINDS = ["colors", "patterns", "materials", "seasons"] as const satisfies VocabularyKind[];
const low = (s: string) => s.trim().toLocaleLowerCase("de");

const idOf = {} as Record<VocabularyKind, Map<string, string>>;
const wordsOf = {} as Record<VocabularyKind, Map<string, string[]>>;
for (const kind of KINDS) {
  idOf[kind] = new Map();
  wordsOf[kind] = new Map();
  for (const locale of LOCALE_LIST) for (const [id, label] of Object.entries(TRANSLATIONS[locale].vocabulary[kind])) {
    for (const word of [id, low(label)]) idOf[kind].set(word, id);
    wordsOf[kind].set(id, [...new Set([...(wordsOf[kind].get(id) ?? [id]), low(label)])]);
  }
}

/** The id behind a word of any language. A word nobody knows stays as it was written. */
export const canonical = (kind: VocabularyKind, word: string): string => idOf[kind].get(low(word)) ?? word;
/** Every spelling of an id, for rules that people write in their own language. */
export const spellings = (kind: VocabularyKind, id: string): string[] => wordsOf[kind].get(canonical(kind, id)) ?? [low(id)];
