import { getSessionUser } from "@/lib/auth/session";
import { throttle } from "@/lib/auth/throttle";
import {
  aiSettings, chatMessages, dailyExclusions, dayPlans, itemPairs, items, itemWears, learnedPreferences, media, memories, outfitFeedback, outfitItems, outfitRatings, outfits, productSearches, profiles, sightings, tripItems, trips, wearLog,
} from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { problem } from "@/lib/server/guard";

/** The API key and the access to ChatGPT are left out on purpose: they live in their own tables, and a download folder is no place for them. */
const TABLES = {
  profil: profiles, erinnerungen: memories, gelernt: learnedPreferences, gesehen: sightings, gespraech: chatMessages, teile: items, passtUeber: itemPairs, outfits, outfitTeile: outfitItems, rueckmeldungen: outfitFeedback,
  getragen: wearLog, einzelnGetragen: itemWears, tage: dayPlans, heuteNicht: dailyExclusions, reisen: trips, packlisten: tripItems, beurteilungen: outfitRatings, fotos: media, produktsuchen: productSearches, kiAnbieter: aiSettings,
};

/** Everything the app knows about the signed-in person, as one file. Row-level security limits every query to their rows. */
export async function GET() {
  const user = await getSessionUser();
  if (!user) return problem(401, "errors.signInAgain");
  if (!(await throttle(`export:${user.id}`, 10, 300))) return problem(429, "errors.tooManyAttemptsLong");
  const data: Record<string, unknown> = { erstellt: new Date().toISOString(), konto: { name: user.name, email: user.email } };
  await runAsUser(user.id, async (tx) => {
    for (const [name, table] of Object.entries(TABLES)) {
      data[name] = await tx.select().from(table);
    }
  });
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8", "Content-Disposition": 'attachment; filename="outfitnoise-daten.json"',
      "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
