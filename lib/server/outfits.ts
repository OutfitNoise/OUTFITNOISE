import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/lib/db/user-transaction";

export type OutfitRow = { id: string; title: string | null; source: string; saved: boolean; itemIds: string[]; wornDays: string[] };

/** Saved or worn outfits with their garments, newest first. */
export async function listOutfits(tx: Tx): Promise<OutfitRow[]> {
  const { rows } = await tx.execute<OutfitRow>(sql`
    SELECT o.id, o.title, o.source, o.saved,
      ARRAY(SELECT i.item_id FROM app.outfit_items i WHERE i.outfit_id = o.id) AS "itemIds",
      ARRAY(SELECT l.worn_on::text FROM app.wear_log l WHERE l.outfit_id = o.id ORDER BY l.worn_on DESC) AS "wornDays"
    FROM app.outfits o
    WHERE o.saved OR EXISTS (SELECT 1 FROM app.wear_log l WHERE l.outfit_id = o.id)
    ORDER BY greatest(o.created_at, (SELECT max(l.created_at) FROM app.wear_log l WHERE l.outfit_id = o.id)) DESC
    LIMIT 200`);
  return rows;
}

export async function wearHistory(tx: Tx, itemId: string): Promise<string[]> {
  const { rows } = await tx.execute<{ day: string }>(sql`
    SELECT DISTINCT l.worn_on::text AS day FROM app.wear_log l
    JOIN app.outfit_items i ON i.user_id = l.user_id AND i.outfit_id = l.outfit_id
    WHERE i.item_id = ${itemId} ORDER BY day DESC LIMIT 60`);
  return rows.map((r) => r.day);
}
