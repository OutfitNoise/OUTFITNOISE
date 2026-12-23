import "server-only";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";
import { resolveLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";
import type { T } from "@/i18n/types";
import { answerChat } from "@/lib/ai/tasks";
import { chatMessages, items, memories, outfitRatings } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { checkedAnswer, mentioned, type ChatState } from "@/lib/domain/chat";
import { occasionLabel } from "@/lib/domain/day";
import { garmentLabel } from "@/lib/domain/explain";
import { ANSWER_REASONS, type AnswerFeedback, type AnswerReason } from "@/lib/domain/feedback";
import { blockOf, checkLook } from "@/lib/domain/rules";
import { spellings } from "@/lib/domain/vocabulary";
import { wordFor } from "@/lib/domain/words";
import { loadDayContext, type DayContext } from "@/lib/server/day-context";
import { blockText, pieceView, toLook, type PieceView } from "@/lib/server/day-view";
import { MAX_MEMORIES } from "@/lib/server/memory";
import { getProfile } from "@/lib/server/profile";
import { ratingContext } from "@/lib/server/rating-context";
import { swapOptions } from "@/lib/server/ratings";
import { loadWardrobe, type WardrobeItem } from "@/lib/server/wardrobe";

/** Facts for the model are always English; it answers in the language of the person. */
const en = translatorFor("en");
const SHOWN = 60;
const KEPT = 200;
/** Messages the model reads again. Older ones cost tokens and rarely matter. */
const REMEMBERED = 10;

const itemIds = z.array(z.uuid()).max(12);
export const questionSchema = z.object({
  requestKey: z.uuid(), text: z.string().trim().min(1).max(1_000), current: itemIds, keep: itemIds, swapId: z.uuid().nullable(), ratingId: z.uuid().nullable(),
});
export type Question = z.infer<typeof questionSchema>;

export type ChatMessage = {
  id: string; from: "person" | "noise"; text: string; dropped: boolean; feedback: AnswerFeedback | null;
  /** null instead of pieces when one of them is gone. */
  looks: { itemIds: string[]; title: string; reason: string; pieces: PieceView[] | null }[];
  /** Still waiting for a yes or no. */
  remember: { memoryId: string; text: string } | null; brand: { itemId: string; brand: string; label: string } | null;
};
export type ChatStateView = { current: PieceView[]; keep: string[]; ratingId: string | null };
export type ChatView = { messages: ChatMessage[]; state: ChatStateView };
/** Something the person can solve, told before the provider is asked. `text` is ready to be read by the person. */
export class ChatProblem extends Error {
  override readonly name = "ChatProblem";
  constructor(readonly code: "piece_blocked" | "still_answering", readonly text: string) {
    super(code);
  }
}

export function stateView(t: T, state: ChatState | undefined, garments: WardrobeItem[]): ChatStateView {
  const byId = new Map(garments.map((g) => [g.id, g]));
  const current = (state?.current ?? []).filter((id) => byId.has(id));
  return { current: current.map((id) => pieceView(t, byId.get(id)!)), keep: (state?.keep ?? []).filter((id) => current.includes(id)), ratingId: state?.ratingId ?? null };
}

export async function chatView(tx: Tx, t: T, wardrobe?: WardrobeItem[]): Promise<ChatView> {
  const garments = wardrobe ?? await loadWardrobe(tx);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const rows = (await tx.select().from(chatMessages).orderBy(desc(chatMessages.createdAt)).limit(SHOWN)).reverse();
  const open = new Set((await tx.select({ id: memories.id }).from(memories).where(eq(memories.confirmed, false))).map((m) => m.id));
  return {
    state: stateView(t, rows.findLast((r) => r.data.state)?.data.state, garments),
    messages: rows.map(({ id, role, text, data, feedback }) => {
      const named = data.brand && byId.get(data.brand.itemId);
      return {
        id, from: role, text, feedback, dropped: !!data.dropped,
        looks: (data.looks ?? []).map((look) => ({ ...look, pieces: look.itemIds.every((i) => byId.has(i)) ? look.itemIds.map((i) => pieceView(t, byId.get(i)!)) : null })),
        remember: data.remember && open.has(data.remember.memoryId) ? data.remember : null,
        brand: data.brand && named && named.brand !== data.brand.brand ? { ...data.brand, label: garmentLabel(t, named) } : null,
      };
    }),
  };
}

/** The look a conversation starts with when it comes from a rating: whatever of it is in the closet. */
export async function ratingState(tx: Tx, ratingId: string): Promise<ChatState | undefined> {
  const [row] = await tx.select({ result: outfitRatings.result }).from(outfitRatings).where(and(eq(outfitRatings.id, ratingId), eq(outfitRatings.status, "done")));
  return row?.result ? { ratingId, keep: [], current: [...new Set((row.result.detections ?? []).flatMap((d) => d.itemId ?? []))] } : undefined;
}

/** With the words of every language, because people do not write ids. */
const describe = (g: WardrobeItem) => [
  g.name, g.subcategory, g.brand, ...(g.colorName ? spellings("colors", g.colorName) : []), ...(g.pattern ? spellings("patterns", g.pattern) : []), ...(g.material ? spellings("materials", g.material) : []),
].filter(Boolean).join(" ");

async function prepare(tx: Tx, context: DayContext, question: Question) {
  const own = (ids: string[]) => [...new Set(ids)].filter((id) => context.byId.has(id));
  const current = own(question.current);
  const swapId = question.swapId && current.includes(question.swapId) ? question.swapId : null;
  const state: ChatState = { current, keep: own(question.keep).filter((id) => current.includes(id)), ratingId: question.ratingId };
  const blockOn = (g: WardrobeItem, t = context.t) => { const block = blockOf(g, context.search.restrictions); return block && blockText(t, g, block); };
  for (const id of swapId ? current.filter((i) => i !== swapId) : state.keep) {
    const reason = blockOn(context.byId.get(id)!);
    if (reason) throw new ChatProblem("piece_blocked", context.t("errors.keptPieceBlocked", { reason }));
  }
  const talkedAbout = mentioned(question.text, context.wardrobe, describe);
  const options = new Map([...current.map((id) => context.byId.get(id)!), ...talkedAbout, ...swapOptions(context)].filter((g) => !blockOn(g)).map((g) => [g.id, g]));
  const [rating] = question.ratingId ? await tx.select({ result: outfitRatings.result }).from(outfitRatings).where(eq(outfitRatings.id, question.ratingId)) : [];
  if (!rating?.result) state.ratingId = null;
  const past = (await tx.select().from(chatMessages).where(ne(chatMessages.requestKey, question.requestKey)).orderBy(desc(chatMessages.createdAt)).limit(REMEMBERED)).reverse();
  const label = (id: string) => { const g = context.byId.get(id); return g ? [garmentLabel(en, g)] : []; };
  return {
    state, swapId, offered: [...options.keys()],
    ai: {
      ...await ratingContext(tx, context, [occasionLabel(en, context.plan.occasion), context.plan.note].filter(Boolean).join(", "), [...options.values()]),
      message: question.text, current, keep: state.keep, swapId,
      history: past.map((m) => ({ from: m.role, text: m.text.slice(0, 600), looks: (m.data.looks ?? []).map((l) => l.itemIds.flatMap(label).join(" + ")) })),
      unavailable: talkedAbout.flatMap((g) => blockOn(g, en) ?? []).slice(0, 8),
      rating: rating?.result ? {
        impression: rating.result.summary ?? "", changes: rating.result.changes.map((c) => c.text),
        seen: (rating.result.detections ?? []).map((d) => (d.itemId && label(d.itemId)[0]) || [d.found.subcategory.value ?? d.found.category.value ?? "piece", d.found.color.value && wordFor(en, "colors", d.found.color.value.name), "not in the wardrobe"].filter(Boolean).join(", ")),
      } : null,
    },
  };
}

/** One question and its answer. A repeated request key returns the first answer instead of paying twice. */
export async function converse(userId: string, question: Question, signal?: AbortSignal): Promise<ChatView> {
  const { requestKey } = question;
  const [t, started] = await runAsUser(userId, async (tx) => {
    const profile = await getProfile(tx, userId);
    const t = translatorFor(resolveLocale({ saved: profile.locale }));
    // messages belong to a profile, and this may be the first thing a new person does
    const [mine] = await tx.insert(chatMessages).values({ userId, requestKey, role: "person", text: question.text }).onConflictDoNothing().returning({ id: chatMessages.id });
    // A problem found here rolls the question back.
    return [t, mine ? { ...await prepare(tx, await loadDayContext(tx, userId, "today"), question), id: mine.id } : null] as const;
  });
  if (!started) {
    const answered = await runAsUser(userId, (tx) => tx.$count(chatMessages, and(eq(chatMessages.requestKey, requestKey), eq(chatMessages.role, "noise"))));
    if (!answered) throw new ChatProblem("still_answering", t("errors.noiseStillAnswering"));
    return runAsUser(userId, (tx) => chatView(tx, t));
  }
  try {
    const answer = await answerChat(userId, started.ai, signal);
    return await runAsUser(userId, async (tx) => {
      // Checked against the wardrobe as it is now: a lot can happen while the provider thinks.
      const now = await loadDayContext(tx, userId, "today");
      const { looks, dropped, state } = checkedAnswer(answer, {
        offered: new Set(started.offered), state: started.state, swapId: started.swapId,
        wearable: (ids) => {
          const look = toLook(now, ids);
          return !!look && checkLook(look, { garments: now.byId, restrictions: now.search.restrictions, pairs: now.pairs }).length === 0;
        },
      });
      const brand = answer.brand?.brand && now.byId.has(answer.brand.itemId) ? answer.brand : undefined;
      const remember = answer.remember && now.profile.learningEnabled ? await propose(tx, userId, answer.remember) : undefined;
      await tx.insert(chatMessages).values({ userId, requestKey, role: "noise", text: answer.reply, data: { state, looks, dropped, brand, remember } });
      const old = tx.select({ id: chatMessages.id }).from(chatMessages).orderBy(desc(chatMessages.createdAt)).offset(KEPT);
      await tx.delete(chatMessages).where(inArray(chatMessages.id, old));
      return chatView(tx, now.t, now.wardrobe);
    });
  } catch (error) {
    // The question goes back into the text field; a lone question would confuse the next answer.
    await runAsUser(userId, (tx) => tx.delete(chatMessages).where(eq(chatMessages.id, started.id)));
    throw error;
  }
}

/** Writes down a guess that waits for the person. The same sentence is offered once, also after a no. */
async function propose(tx: Tx, userId: string, text: string) {
  const same = sql`lower(${text})`;
  const known = await tx.$count(memories, sql`lower(${memories.text}) = ${same}`);
  const offered = await tx.$count(chatMessages, sql`lower(${chatMessages.data}->'remember'->>'text') = ${same}`);
  if (known || offered || (await tx.$count(memories)) >= MAX_MEMORIES) return undefined;
  const [{ id }] = await tx.insert(memories).values({ userId, text, confirmed: false }).returning({ id: memories.id });
  return { memoryId: id, text };
}

export async function setBrand(tx: Tx, itemId: string, brand: string): Promise<boolean> {
  const changed = await tx.update(items).set({ brand, version: sql`${items.version} + 1`, updatedAt: new Date() }).where(eq(items.id, itemId));
  return !!changed.rowCount;
}

/** The person does not want this brand entered. */
export const declineBrand = (tx: Tx, messageId: string) =>
  tx.update(chatMessages).set({ data: sql`${chatMessages.data} - 'brand'` }).where(eq(chatMessages.id, messageId));

export const answerFeedbackSchema = z.object({
  about: z.enum(["rating", "message"]), id: z.uuid(), verdict: z.union([z.literal(1), z.literal(-1)]),
  reasons: z.array(z.enum(Object.keys(ANSWER_REASONS) as [AnswerReason, ...AnswerReason[]])).max(6), note: z.string().trim().max(300),
});
export async function rateAnswer(tx: Tx, { about, id, verdict, reasons, note }: z.infer<typeof answerFeedbackSchema>): Promise<boolean> {
  const feedback: AnswerFeedback = { verdict, reasons: [...new Set(reasons)].filter((r) => ANSWER_REASONS[r].verdict === verdict), note };
  const changed = about === "rating"
    ? await tx.update(outfitRatings).set({ feedback }).where(eq(outfitRatings.id, id))
    : await tx.update(chatMessages).set({ feedback }).where(and(eq(chatMessages.id, id), eq(chatMessages.role, "noise")));
  return !!changed.rowCount;
}
