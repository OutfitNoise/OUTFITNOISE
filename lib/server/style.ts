import "server-only";
import { eq, sql } from "drizzle-orm";
import { profiles } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { isEmpty, toColumns, type AnswersPatch } from "@/lib/domain/style-profile";
import { getProfile } from "@/lib/server/profile";

/** Writes only the answers of the patch, so two devices do not undo each other. An empty answer vanishes. */
export async function saveAnswers(tx: Tx, userId: string, patch: AnswersPatch, step?: number): Promise<void> {
  await getProfile(tx, userId);
  const { columns, style } = toColumns(patch);
  const given = Object.fromEntries(Object.entries(style).filter(([, a]) => !isEmpty(a)));
  const gone = Object.keys(style).filter((key) => !(key in given));
  await tx.update(profiles).set({
    ...columns, ...(step === undefined ? {} : { onboardingStep: step }), updatedAt: new Date(),
    style: sql`(${profiles.style} - ${sql.param(gone)}::text[]) || ${JSON.stringify(given)}::jsonb`,
  }).where(eq(profiles.userId, userId));
}

/** Takes back every answer of the style profile. It does not start the questions again by itself. */
export async function clearStyle(tx: Tx, userId: string): Promise<void> {
  await tx.update(profiles).set({
    style: {}, styleText: "", styleTags: [], favoriteColors: [], contrast: 0, shareBodyData: false, onboarding: "done", onboardingStep: 0, updatedAt: new Date(),
  }).where(eq(profiles.userId, userId));
}
