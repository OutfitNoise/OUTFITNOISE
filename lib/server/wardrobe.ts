import "server-only";
import { sql } from "drizzle-orm";
import { items } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import type { Crop, Garment } from "@/lib/domain/types";

type ItemRow = typeof items.$inferSelect;
export type WardrobeItem = Garment &
  Pick<ItemRow, "detail" | "brand" | "shopUrl" | "lettering" | "size" | "product" | "secondaryColors" | "printColors" | "fit" | "notes" | "priceCents" | "analysisStatus" | "analysisError" | "version"> & {
    crop: Crop | null;
    mediaId: string | null;
    hasCutout: boolean;
    /** The cutout was drawn by an AI. */
    aiCutout: boolean;
    /** Width divided by height of the picture that is shown. */
    aspect: number | null;
    createdAt: string;
  };

/** Garment and day, from looks of the app and from photos. One day can appear twice. */
export const WORN_DAYS = sql`
  SELECT oi.item_id, l.worn_on FROM app.wear_log l JOIN app.outfit_items oi ON oi.user_id = l.user_id AND oi.outfit_id = l.outfit_id
  UNION ALL SELECT item_id, worn_on FROM app.item_wears`;

/** The whole wardrobe with wear counts in one query. RLS limits it to the owner of the transaction. */
export async function loadWardrobe(tx: Tx): Promise<WardrobeItem[]> {
  const { rows } = await tx.execute<Record<string, unknown>>(sql`
    SELECT i.id, i.name, i.category, i.layer, i.subcategory, i.color_name AS "colorName", i.color_hex AS "colorHex",
      i.secondary_colors AS "secondaryColors", i.print_colors AS "printColors", i.fit, i.notes, i.pattern, i.material, i.warmth, i.formality, i.waterproof, i.length,
      i.seasons, i.style_tags AS "styleTags", i.detail, i.brand, i.shop_url AS "shopUrl", i.lettering, i.size, i.product, i.provenance, i.crop, i.availability, i.never_wear AS "neverWear",
      i.price_cents AS "priceCents", i.analysis_status AS "analysisStatus", i.analysis_error AS "analysisError", i.version,
      i.created_at AS "createdAt", m.id AS "mediaId",
      EXISTS (SELECT 1 FROM app.media_variants v WHERE v.media_id = m.id AND v.variant = 'cutout') AS "hasCutout",
      EXISTS (SELECT 1 FROM app.media_variants v WHERE v.media_id = m.id AND v.variant = 'cutout' AND v.ai_edited) AS "aiCutout",
      (SELECT v.width::float8 / v.height FROM app.media_variants v WHERE v.media_id = m.id AND v.variant IN ('card', 'cutout')
        ORDER BY v.variant = 'cutout' DESC LIMIT 1) AS aspect,
      coalesce(w.days, 0)::int AS "wearCount", w.last AS "lastWornOn"
    FROM app.items i
    LEFT JOIN app.media m ON m.user_id = i.user_id AND m.item_id = i.id
    LEFT JOIN (
      SELECT item_id, count(DISTINCT worn_on) AS days, max(worn_on)::text AS last FROM (${WORN_DAYS}) d GROUP BY item_id
    ) w ON w.item_id = i.id
    ORDER BY i.created_at DESC, i.id`);
  return rows.map((r) => ({ ...r, createdAt: new Date(r.createdAt as string).toISOString() })) as WardrobeItem[];
}
