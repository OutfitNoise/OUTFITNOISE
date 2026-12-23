"use server";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { chatMessages } from "@/lib/db/schema";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { answerFeedbackSchema, declineBrand, rateAnswer, setBrand } from "@/lib/server/chat";

export async function clearChatAction() {
  await withUserTransaction((tx) => tx.delete(chatMessages));
}
export async function setBrandAction(itemId: string, brand: string): Promise<{ ok: boolean; text?: string }> {
  const [id, value] = [z.uuid().parse(itemId), z.string().trim().min(1).max(60).parse(brand)];
  return (await withUserTransaction((tx) => setBrand(tx, id, value))) ? { ok: true } : { ok: false, text: (await getT())("errors.itemGone") };
}
export async function declineBrandAction(messageId: string) {
  const id = z.uuid().parse(messageId);
  await withUserTransaction((tx) => declineBrand(tx, id));
}
export async function rateAnswerAction(input: z.input<typeof answerFeedbackSchema>): Promise<{ ok: boolean; text?: string }> {
  const parsed = answerFeedbackSchema.parse(input);
  return (await withUserTransaction((tx) => rateAnswer(tx, parsed))) ? { ok: true } : { ok: false, text: (await getT())("errors.answerGone") };
}
