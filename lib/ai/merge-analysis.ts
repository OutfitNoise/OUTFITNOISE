import type { ItemAnalysis, Judged } from "@/lib/ai/schemas";
import type { items } from "@/lib/db/schema";
import type { Attribute } from "@/lib/domain/types";

type Item = typeof items.$inferSelect;
type Columns = Partial<typeof items.$inferInsert>;

/**
 * The columns an analysis may write into the item as it is now. Confirmed values always win, and "unknown" never
 * erases something that is already there. The category is the person's own choice and stays.
 */
export function mergeAnalysis(item: Pick<Item, "category" | "provenance" | "brand">, analysis: ItemAnalysis): Columns {
  const provenance = { ...item.provenance };
  const columns: Columns = { provenance };
  const take = <T>(attribute: Attribute, found: Judged<T>, toColumns: (value: T) => Columns) => {
    if (provenance[attribute] === "confirmed" || found.certainty === "unknown") return;
    Object.assign(columns, toColumns(found.value));
    provenance[attribute] = found.certainty;
  };
  if (item.category === "top") take("layer", analysis.layer, (layer) => ({ layer }));
  take("subcategory", analysis.subcategory, (subcategory) => ({ subcategory }));
  take("color", analysis.color, ({ name, hex }) => ({ colorName: name, colorHex: hex }));
  take("secondaryColors", analysis.secondaryColors, (secondaryColors) => ({ secondaryColors }));
  take("printColors", analysis.printColors, (printColors) => ({ printColors }));
  take("fit", analysis.fit, (fit) => ({ fit }));
  take("pattern", analysis.pattern, (pattern) => ({ pattern }));
  take("material", analysis.material, (material) => ({ material }));
  take("warmth", analysis.warmth, (warmth) => ({ warmth }));
  take("formality", analysis.formality, (formality) => ({ formality }));
  take("waterproof", analysis.waterproof, (waterproof) => ({ waterproof }));
  take("length", analysis.length, (length) => ({ length }));
  take("seasons", analysis.seasons, (seasons) => ({ seasons }));
  take("styleTags", analysis.styleTags, (styleTags) => ({ styleTags }));
  take("detail", analysis.detail, (detail) => ({ detail }));
  take("lettering", analysis.lettering, (lettering) => ({ lettering }));
  if (!item.brand && analysis.brand.value) columns.brand = analysis.brand.value;
  return columns;
}
