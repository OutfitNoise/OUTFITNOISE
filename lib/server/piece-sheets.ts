import "server-only";
import { pieceSheet, PER_SHEET } from "@/lib/ai/image";
import { slotOf, SLOTS } from "@/lib/domain/types";
import { readVariant } from "@/lib/media/store";
import type { WardrobeItem } from "@/lib/server/wardrobe";

/**
 * How many sheets go along with one question. Each costs about as much as one photo; beyond this the model knows the pieces from
 * their description only. Groq refuses a question with more than three pictures: https://console.groq.com/docs/vision (December 2026).
 */
export const mostSheets = (baseUrl: string): number => (URL.parse(baseUrl)?.hostname === "api.groq.com" ? 3 : 5);
/** Files are decrypted and scaled in small groups, so that a large closet does not fill the memory. */
const AT_ONCE = 8;

export type PieceSheets = { sheets: Buffer[]; /** Number on the sheets by id. */ numbers: Map<string, number> };

/** The own pieces as numbered contact sheets, similar ones next to each other. `items` come from the wardrobe of this person, best first. */
export async function pieceSheets(userId: string, items: WardrobeItem[], most: number): Promise<PieceSheets> {
  const wanted = items.filter((g) => g.mediaId).slice(0, most * PER_SHEET).sort((a, b) => SLOTS.indexOf(slotOf(a)) - SLOTS.indexOf(slotOf(b)));
  const found: { id: string; data: Buffer; crop: WardrobeItem["crop"] }[] = [];
  for (let i = 0; i < wanted.length; i += AT_ONCE) {
    found.push(...(await Promise.all(wanted.slice(i, i + AT_ONCE).map(async (g) => {
      // One unreadable file must not cost the person their looks.
      const picture = await readVariant(userId, g.mediaId!, g.hasCutout ? "cutout" : "card").catch(() => null);
      return picture ? [{ id: g.id, data: picture.data, crop: g.hasCutout ? null : g.crop }] : [];
    }))).flat());
  }
  const sheets: Buffer[] = [];
  for (let i = 0; i < found.length; i += PER_SHEET) sheets.push(await pieceSheet(found.slice(i, i + PER_SHEET), i + 1));
  return { sheets, numbers: new Map(found.map(({ id }, i) => [id, i + 1])) };
}
