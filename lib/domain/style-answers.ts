import { z } from "zod";
import type { Answer } from "@/lib/domain/style-profile";
import { QUESTIONS, SIZE_KINDS, type Question } from "@/lib/domain/style-questions";
import { canonical } from "@/lib/domain/vocabulary";
import type { VocabularyKind } from "@/lib/domain/words";

const word = z.string().trim().min(1).max(40);
/** Own words are welcome; those that mean a known colour, pattern or material become its id. */
const own = (q: { words?: VocabularyKind }) => (q.words ? word.transform((w) => canonical(q.words!, w)) : word);
function schemaOf(q: Question): z.ZodType<Answer> {
  switch (q.kind) {
    case "text":
    case "area": return z.string().trim().max(q.max);
    case "number": return z.number().min(q.min).max(q.max);
    case "toggle": return z.boolean();
    case "one":
    case "scale": return z.enum(q.options);
    case "many": return z.array(q.own ? own(q) : z.enum(q.options)).max(60);
    case "marks": return z.record(q.own ? own(q) : z.string().refine((name) => q.options.includes(name)), z.enum(q.marks))
      .refine((marks) => Object.keys(marks).length <= 80 && (!q.single || Object.values(marks).filter((m) => m === q.single).length <= 1));
    case "sizes": return z.array(z.object({ kind: z.enum(SIZE_KINDS), size: z.string().trim().min(1).max(20), brand: z.string().trim().max(40) })).max(40);
  }
}
/** A change to some answers. null takes an answer back; questions that do not exist are dropped. */
export const answersPatch = z.object(Object.fromEntries(QUESTIONS.map((q) => [q.key, schemaOf(q).nullable().optional()])));
