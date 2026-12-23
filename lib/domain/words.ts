import { labelOr, type T } from "@/i18n/types";

/** Words that are stored as ids, so that they mean the same in every language. */
export type VocabularyKind = "colors" | "patterns" | "materials" | "seasons";
/** What the person reads for a stored id. Own words stay as they were typed. */
export const wordFor = (t: T, kind: VocabularyKind, id: string): string => labelOr(t, `vocabulary.${kind}.${id}`, id);
/** For words that stand alone, such as an option. */
export const capitalized = (word: string): string => word.charAt(0).toUpperCase() + word.slice(1);
