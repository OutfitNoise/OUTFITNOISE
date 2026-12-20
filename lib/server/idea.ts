import "server-only";
import { AiError } from "@/lib/ai/errors";
import { rerank } from "@/lib/ai/tasks";
import { runAsUser } from "@/lib/db/user-transaction";
import { OCCASIONS } from "@/lib/domain/day";
import { checkLook, lookDistance, MIN_DISTANCE } from "@/lib/domain/rules";
import { forAi, toAnswers } from "@/lib/domain/style-profile";
import type { Look } from "@/lib/domain/types";
import { loadDayContext, type DayChoice, type DayContext } from "@/lib/server/day-context";
import { lookView, toLook, type LookView } from "@/lib/server/day-view";
import { activeMemories } from "@/lib/server/memory";
import { localDay } from "@/lib/server/profile";
import { swapOptions } from "@/lib/server/ratings";

const violations = (context: DayContext, look: Look) => checkLook(look, {
  garments: context.byId, restrictions: context.search.restrictions, pairs: context.pairs, needsOuter: context.needs.needsOuter, pinnedId: context.plan.pinnedId ?? undefined,
});

/** Asks the provider without an open transaction and checks its answer against the wardrobe as it is afterwards. */
export async function findIdea(userId: string, request: { choice: DayChoice; shown: string[][] }): Promise<LookView | null> {
  const read = () => runAsUser(userId, (tx) => loadDayContext(tx, userId, request.choice));
  const before = await read();
  const remember = await runAsUser(userId, (tx) => activeMemories(tx, localDay(before.profile.timezone)));
  const looks = request.shown.map((ids) => toLook(before, ids)).filter((l): l is Look => l !== null);
  const garments = new Map(swapOptions(before).map((g) => [g.id, g]));
  for (const id of [...looks.flat().map((w) => w.itemId), ...(before.plan.pinnedId ? [before.plan.pinnedId] : [])]) garments.set(id, before.byId.get(id)!);
  const { occasion, eveningOccasion, note } = before.plan;
  try {
    const ranked = await rerank(userId, {
      candidates: { garments: [...garments.values()], looks },
      taste: { profile: forAi(toAnswers(before.profile)), remember },
      occasion: [OCCASIONS[occasion].label, eveningOccasion && `abends ${OCCASIONS[eveningOccasion].label}`, note].filter(Boolean).join(", "),
      check: (look) => violations(before, look),
    });
    const after = await read();
    const fresh = ranked.find(({ look }) =>
      look.every((w) => after.byId.has(w.itemId)) && violations(after, look).length === 0 && looks.every((shown) => lookDistance(shown, look) >= MIN_DISTANCE));
    if (!fresh) return null;
    const view = lookView(after, fresh.look, "idea");
    return { ...view, notes: { ...view.notes, reasons: [{ text: fresh.reason, basis: "Meinung deines KI-Anbieters" }, ...view.notes.reasons] } };
  } catch (error) {
    if (error instanceof AiError) return null;
    throw error;
  }
}
