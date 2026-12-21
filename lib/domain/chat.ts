import type { ChatAnswer } from "@/lib/ai/schemas";
import { comboKey } from "@/lib/domain/types";

export type ChatLook = { itemIds: string[]; title: string; reason: string };
/** What the conversation is about: the look on the table, what must stay in it and the rating it started from. */
export type ChatState = { current: string[]; keep: string[]; ratingId: string | null };
export type ChatData = {
  state?: ChatState; looks?: ChatLook[];
  /** A proposal did not pass our checks and is not shown. */
  dropped?: boolean;
  remember?: { memoryId: string; text: string }; brand?: { itemId: string; brand: string };
};

const words = (text: string) => text.toLocaleLowerCase("de").split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2);
/** Own garments that a sentence talks about, best hit first. German endings differ, so parts of words count. */
export function mentioned<T>(sentence: string, garments: T[], describe: (garment: T) => string, limit = 20): T[] {
  const said = [...new Set(words(sentence))];
  const meets = (a: string, b: string) => a === b || (a.length > 3 && b.includes(a)) || (b.length > 3 && a.includes(b));
  return garments
    .map((garment) => { const own = words(describe(garment)); return { garment, hits: said.filter((w) => own.some((o) => meets(w, o))).length }; })
    .filter(({ hits }) => hits > 0).sort((a, b) => b.hits - a.hits).slice(0, limit).map(({ garment }) => garment);
}

/**
 * The answer of the model after our checks. What the person has fixed stays, no matter what the model says: a proposal
 * without it is dropped, and only an explicit release lets it go.
 */
export function checkedAnswer(answer: ChatAnswer, rules: {
  offered: ReadonlySet<string>; wearable: (itemIds: string[]) => boolean; state: ChatState; /** Only this garment may change. */ swapId: string | null;
}): { looks: ChatLook[]; dropped: boolean; state: ChatState } {
  const { offered, state, swapId } = rules;
  const released = new Set(answer.release);
  const keep = [...new Set([...state.keep.filter((id) => !released.has(id)), ...answer.keep.filter((id) => state.current.includes(id))])];
  const fixed = swapId ? state.current.filter((id) => id !== swapId) : keep;
  const seen = new Set([comboKey(state.current)]);
  const looks = answer.looks.filter(({ itemIds }) => {
    const key = comboKey(itemIds);
    if (seen.has(key) || !itemIds.every((id) => offered.has(id)) || !fixed.every((id) => itemIds.includes(id)) || (swapId && itemIds.includes(swapId)) || !rules.wearable(itemIds)) return false;
    seen.add(key);
    return true;
  });
  const current = looks[0]?.itemIds ?? state.current;
  return { looks, dropped: looks.length < answer.looks.length, state: { ...state, current, keep: keep.filter((id) => current.includes(id)) } };
}
