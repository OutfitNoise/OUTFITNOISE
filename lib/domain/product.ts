import { pageKey } from "@/lib/domain/shop-url";

/** What a shop page said about a garment. `priceCents` is the price there on that day, never what the person paid. */
export type ProductFacts = { name: string | null; sku: string | null; gtin: string | null; color: string | null; priceCents: number | null; readAt: string };
type Known = { shopUrl: string | null; product: Pick<ProductFacts, "sku" | "gtin" | "color"> | null };

const plain = (s: string) => s.toLocaleLowerCase("de").replace(/[^\p{L}\p{N}]/gu, "");
const equal = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && plain(a) === plain(b);

/** The same product in the same colour. A different article number proves nothing: many shops number every size. */
export function sameProduct(a: Known, b: Known): boolean {
  if (equal(a.product?.gtin, b.product?.gtin)) return true;
  if (a.product?.color && b.product?.color && !equal(a.product.color, b.product.color)) return false;
  if (!a.shopUrl || !b.shopUrl) return false;
  const [x, y] = [pageKey(a.shopUrl), pageKey(b.shopUrl)];
  return x.page === y.page || (x.host === y.host && equal(a.product?.sku, b.product?.sku));
}
