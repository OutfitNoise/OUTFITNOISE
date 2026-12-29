import "server-only";
import { cookies } from "next/headers";
import { CHATGPT_COOKIE } from "@/lib/ai/chatgpt-errors";
import { defaultProviderOffer } from "@/lib/ai/client";
import { readAiSetup, type AiAccess } from "@/lib/ai/credentials";
import { tokensUsed } from "@/lib/ai/limits";
import { openRouterWay } from "@/lib/ai/openrouter";
import { OPENROUTER_RESULTS } from "@/lib/ai/openrouter-result";
import type { Tx } from "@/lib/db/user-transaction";

/** Everything the AI settings show, in the settings and in the start. `openrouter` comes from the address after a sign-in there. */
export async function readAiSection(tx: Tx, userId: string, { openrouter }: { openrouter?: string | string[] }) {
  const setup = await readAiSetup(tx, userId);
  const result = OPENROUTER_RESULTS.find((known) => known === openrouter) ?? null;
  // A phone may load the page anew while the person is away copying the address. It opens where they left.
  const way: AiAccess = result ? "key" : (await cookies()).has(CHATGPT_COOKIE) ? "chatgpt" : setup.access;
  return { setup, way, offer: defaultProviderOffer(), openRouter: { ...openRouterWay(), result }, tokens: await tokensUsed(tx) };
}
export type AiSectionData = Awaited<ReturnType<typeof readAiSection>>;
