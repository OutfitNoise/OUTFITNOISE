import "server-only";
import { sql } from "drizzle-orm";
import { resolveLocale } from "@/i18n/config";
import { translatorFor } from "@/i18n/translator";
import { readInspiration } from "@/lib/ai/tasks";
import { memories } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { checkedFindings, withChosen, type Chosen, type Finding } from "@/lib/domain/inspiration";
import type { Kind } from "@/lib/domain/inspiration-kinds";
import { toAnswers } from "@/lib/domain/style-profile";
import { MAX_MEMORIES } from "@/lib/server/memory";
import { getProfile } from "@/lib/server/profile";
import { saveAnswers } from "@/lib/server/style";

export type InspirationView = { findings: Finding[]; notes: string[] };

/** Looks at the pictures and forgets them. Nothing is stored before the person agrees. */
export async function findPreferences(userId: string, input: { sheet: Buffer; count: number; kind: Kind; signal?: AbortSignal }): Promise<InspirationView> {
  const { findings, notes } = await readInspiration(userId, input);
  return runAsUser(userId, async (tx) => {
    const profile = await getProfile(tx, userId);
    return { findings: checkedFindings(translatorFor(resolveLocale({ saved: profile.locale })), findings, toAnswers(profile), input.count), notes };
  });
}

export async function acceptPreferences(tx: Tx, userId: string, input: { kind: Kind; chosen: Chosen[]; notes: string[] }): Promise<{ ok: true } | { ok: false; text: string }> {
  const profile = await getProfile(tx, userId);
  const t = translatorFor(resolveLocale({ saved: profile.locale }));
  const patch = withChosen(toAnswers(profile), input.chosen, input.kind);
  if (!patch) return { ok: false, text: t("errors.profileQuestionsChanged") };
  const known = new Set((await tx.select({ text: sql<string>`lower(${memories.text})` }).from(memories)).map((m) => m.text));
  const fresh = [...new Set(input.notes)].filter((text) => !known.has(text.toLowerCase()));
  if (known.size + fresh.length > MAX_MEMORIES) return { ok: false, text: t("errors.memoriesFullInspiration", { max: MAX_MEMORIES }) };
  if (Object.keys(patch).length) await saveAnswers(tx, userId, patch);
  if (fresh.length) await tx.insert(memories).values(fresh.map((text) => ({ userId, text })));
  return { ok: true };
}
