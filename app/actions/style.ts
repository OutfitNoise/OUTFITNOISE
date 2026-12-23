"use server";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { chatMessages, learnedPreferences, memories, profiles, sightings } from "@/lib/db/schema";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { KINDS } from "@/lib/domain/inspiration-kinds";
import { answersPatch } from "@/lib/domain/style-answers";
import { type AnswersPatch } from "@/lib/domain/style-profile";
import { STEPS } from "@/lib/domain/style-questions";
import { acceptPreferences } from "@/lib/server/inspiration";
import { MAX_MEMORIES } from "@/lib/server/memory";
import { clearStyle, saveAnswers } from "@/lib/server/style";

const stepNumber = z.int().min(0).max(STEPS.length - 1);

export async function saveAnswersAction(patch: AnswersPatch, step?: number): Promise<{ ok: boolean }> {
  const parsed = answersPatch.safeParse(patch);
  if (!parsed.success) return { ok: false };
  const at = stepNumber.optional().parse(step);
  await withUserTransaction((tx, userId) => saveAnswers(tx, userId, parsed.data as AnswersPatch, at));
  return { ok: true };
}

/** "Later" never reopens a finished profile. */
export async function closeOnboardingAction(how: "later" | "done") {
  const change = z.enum(["later", "done"]).parse(how) === "done"
    ? { onboarding: "done" as const, onboardingStep: 0 }
    : { onboarding: sql`CASE WHEN ${profiles.onboarding} = 'done' THEN 'done' ELSE 'later' END` };
  await withUserTransaction((tx, userId) => tx.update(profiles).set(change).where(eq(profiles.userId, userId)));
}
const word = z.string().trim().min(1);
const acceptSchema = z.object({
  kind: z.enum(KINDS), chosen: z.array(z.object({ feature: word.max(30), value: word.max(40) })).max(60), notes: z.array(word.max(200)).max(3),
});
export async function acceptPreferencesAction(input: z.input<typeof acceptSchema>): Promise<{ ok: boolean; text?: string }> {
  const parsed = acceptSchema.parse(input);
  return withUserTransaction((tx, userId) => acceptPreferences(tx, userId, parsed));
}
export async function clearStyleAction() {
  await withUserTransaction(clearStyle);
}

const memorySchema = z.object({ id: z.uuid().nullable(), text: z.string().trim().min(1).max(300), validUntil: z.iso.date().nullable() });
export async function saveMemoryAction(input: z.input<typeof memorySchema>): Promise<{ ok: boolean; text?: string }> {
  const [t, parsed] = [await getT(), memorySchema.safeParse(input)];
  if (!parsed.success) return { ok: false, text: t("errors.memoryInvalid", { max: 300 }) };
  const { id, ...values } = parsed.data;
  return withUserTransaction(async (tx, userId) => {
    if (id) {
      const changed = await tx.update(memories).set({ ...values, confirmed: true, updatedAt: new Date() }).where(eq(memories.id, id));
      return changed.rowCount ? { ok: true } : { ok: false, text: t("errors.entryGone") };
    }
    if ((await tx.$count(memories)) >= MAX_MEMORIES) return { ok: false, text: t("errors.memoriesFull", { max: MAX_MEMORIES }) };
    await tx.insert(memories).values({ ...values, userId });
    return { ok: true };
  });
}
export async function changeMemoryAction(id: string, change: "confirm" | "mute" | "unmute" | "delete") {
  const which = eq(memories.id, z.uuid().parse(id));
  await withUserTransaction((tx) => (change === "delete" ? tx.delete(memories).where(which) : tx.update(memories).set({ ...(change === "confirm" ? { confirmed: true } : { muted: change === "mute" }), updatedAt: new Date() }).where(which)));
}

export async function changeLearnedAction(key: string, change: "confirm" | "mute" | "unmute" | "delete") {
  const which = eq(learnedPreferences.key, z.string().min(1).max(120).parse(key));
  await withUserTransaction((tx) => {
    if (change === "delete") return tx.delete(learnedPreferences).where(which);
    if (change !== "confirm") return tx.update(learnedPreferences).set({ muted: change === "mute" }).where(which);
    // A confirmed preference counts as much as one that came up several times.
    return tx.update(learnedPreferences).set({ confirmed: true, muted: false, weight: sql`sign(${learnedPreferences.weight}) * greatest(abs(${learnedPreferences.weight}), 0.6)` }).where(which);
  });
}
export async function setLearningAction(on: boolean) {
  const learningEnabled = z.boolean().parse(on);
  await withUserTransaction((tx, userId) => tx.update(profiles).set({ learningEnabled }).where(eq(profiles.userId, userId)));
}
export async function resetMemoryAction() {
  await withUserTransaction(async (tx) => {
    await tx.delete(memories);
    await tx.delete(learnedPreferences);
    await tx.delete(sightings);
    await tx.delete(chatMessages);
  });
}
