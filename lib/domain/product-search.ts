import { CATEGORY_LABEL } from "@/lib/domain/labels";
import type { ItemCategory } from "@/lib/domain/types";

/** Everything that decides what one search may cost. */
export const SEARCH_LIMITS = { searches: 3, results: 10, read: 8, compared: 5, reuseDays: 7 } as const;
export const MAX_QUERY = 200;

/** How alike a found product looks. "different" is kept, so that it is not shown again, but never offered. */
export const MATCHES = ["same", "likely", "possible", "similar", "different"] as const;
export type ProductMatch = (typeof MATCHES)[number];
export const MATCH_LABEL: Record<Exclude<ProductMatch, "different">, string> = {
  same: "Sehr wahrscheinlich", likely: "Wahrscheinlich", possible: "Möglicherweise", similar: "Ähnlicher Artikel",
};
export type Candidate = {
  url: string; name: string; brand: string | null; color: string | null; priceCents: number | null; imageUrl: string | null;
  match: ProductMatch | null; reason: string | null;
};
/** Best first. Without a comparison the order of the search stays. */
export const ranked = <T extends Pick<Candidate, "match">>(list: T[]): T[] => {
  const place = (c: T) => (c.match ? MATCHES.indexOf(c.match) : MATCHES.indexOf("similar"));
  return list.filter((c) => c.match !== "different").sort((a, b) => place(a) - place(b));
};

export const COUNTRIES = [["DE", "Deutschland"], ["AT", "Österreich"], ["CH", "Schweiz"], ["FR", "Frankreich"], ["NL", "Niederlande"], ["GB", "Großbritannien"], ["US", "USA"]] as const;
export const COUNTRY_CODES = COUNTRIES.map(([code]) => code);

type Describable = {
  name?: string; brand: string | null; lettering: string | null; detail: string | null; subcategory: string | null; colorName: string | null; category: ItemCategory | null;
  product?: { sku: string | null } | null;
};
/** A first wording, made of what is visible. The person sees and changes it before anything is sent. */
export function searchWords(g: Describable): string {
  const parts = [g.brand, g.name, g.lettering, g.subcategory ?? (g.name ? null : g.category && CATEGORY_LABEL[g.category]), g.colorName, g.lettering && g.detail, g.product?.sku];
  const used = new Set<string>();
  const words = parts.filter(Boolean).join(" ").split(/[\s·,]+/).filter((word) => {
    const key = word.toLocaleLowerCase("de");
    return word && !used.has(key) && used.add(key);
  });
  let text = "";
  for (const word of words) if (text.length + word.length < 120) text += `${text && " "}${word}`;
  return text;
}
