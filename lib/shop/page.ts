import { Parser } from "htmlparser2";
import { pageKey } from "@/lib/domain/shop-url";

const MAX_IMAGES = 6;
const MAX_VARIANTS = 24;

/** What a shop page says about its product. Null means: the page does not say. */
export type ShopProduct = {
  name: string | null; brand: string | null; material: string | null; priceCents: number | null; color: string | null;
  /** Article number of the maker, otherwise of the shop. */
  sku: string | null; gtin: string | null;
};
/** The colours of one product; `url` leads to the page of that colour. Empty when there is nothing to choose. */
export type ShopVariant = { color: string; url: string };
export type ShopPage = ShopProduct & { imageUrls: string[]; variants: ShopVariant[] };
type Found = ShopProduct & { images: string[] };

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]);

/** Plain text: many shops leave tags and entities such as &amp; inside their structured data. */
function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  let plain = "";
  new Parser({ ontext: (part) => (plain += part) }).end(value.slice(0, 2_000));
  return plain.replace(/\s+/g, " ").trim().slice(0, max).trim() || null;
}

/** "49.95", "49,95 €", "1.299,00" or 49.95. The last separator is the decimal one when one or two digits follow it. */
export function toCents(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const digits = String(value).replace(/[^\d.,]/g, "");
  const [, whole, part = ""] = /^([\d.,]*?)(?:[.,](\d{1,2}))?$/.exec(digits) ?? [];
  if (!whole || !/\d/.test(whole)) return null;
  const cents = Number(whole.replace(/[.,]/g, "")) * 100 + Number(part.padEnd(2, "0"));
  return cents > 0 && cents <= 100_000_00 ? cents : null;
}

const hasType = (node: Json, ...types: string[]) => listOf(node["@type"]).some((t) => typeof t === "string" && types.includes(t.split(/[/#:]/).at(-1)!));

/** The first product in document order is the one the page is about. */
function findProduct(value: unknown, depth = 0): Json | null {
  if (depth > 6) return null;
  for (const entry of listOf(value)) {
    if (!isObject(entry)) continue;
    if (hasType(entry, "Product", "ProductGroup")) return entry;
    for (const key of ["@graph", "mainEntity", "itemListElement", "item"]) {
      const found = findProduct(entry[key], depth + 1);
      if (found) return found;
    }
  }
  return null;
}

const imagesOf = (value: unknown): string[] =>
  listOf(value).flatMap((entry) => listOf(isObject(entry) ? (entry.contentUrl ?? entry.url) : entry)).filter((url): url is string => typeof url === "string" && !!url.trim());
const gtinOf = (node: Json): string | null => {
  const digits = [node.gtin13, node.gtin, node.gtin14, node.gtin12, node.gtin8].map((value) => String(value ?? "").trim());
  return digits.find((d) => /^(\d{8}|\d{12,14})$/.test(d) && !/^0+$/.test(d)) ?? null;
};
function priceOf(offers: unknown): number | null {
  for (const offer of listOf(offers).filter(isObject)) {
    const spec = listOf(offer.priceSpecification).find(isObject);
    const currency = offer.priceCurrency ?? spec?.priceCurrency;
    const cents = currency === "EUR" ? toCents(offer.price ?? offer.lowPrice ?? spec?.price) : null;
    if (cents !== null) return cents;
  }
  return null;
}

const code = (value: unknown) => text(typeof value === "number" ? String(value) : value, 60);
const named = (value: unknown, max: number) => listOf(value).map((v) => text(isObject(v) ? v.name : v, max)).find(Boolean) ?? null;
const readNode = (node: Json): Found => ({
  name: text(node.name, 80), brand: named(node.brand, 60), material: named(node.material, 60), priceCents: priceOf(node.offers), color: named(node.color, 80),
  sku: code(node.mpn) ?? code(node.sku) ?? code(node.productGroupID), gtin: gtinOf(node), images: imagesOf(node.image),
});

/** One variant at a time: its colour, price and pictures belong together and are never mixed with those of another one. */
function readProduct(node: Json, wanted: (variants: Json[]) => Json | undefined): Found {
  const own = readNode(node);
  const variants = listOf(node.hasVariant).filter(isObject);
  const chosen = wanted(variants) ?? variants[0];
  if (!chosen) return own;
  const variant = readNode(chosen);
  // With several sizes in this colour nobody knows which number is that of the person's garment.
  const single = variants.filter((v) => named(v.color, 80) === variant.color).length === 1;
  return {
    name: own.name ?? variant.name, brand: own.brand ?? variant.brand, material: own.material ?? variant.material,
    priceCents: variant.priceCents ?? own.priceCents, color: variant.color ?? own.color,
    sku: (single ? variant.sku : null) ?? own.sku, gtin: (single ? variant.gtin : null) ?? own.gtin,
    images: variant.images.length ? variant.images : own.images,
  };
}

/**
 * Structured data first, then the preview tags every messenger uses. Null when the page does not call itself a product:
 * a dead link often ends on a category page, whose preview picture is the logo of the shop.
 */
export function readShopPage(html: string, pageUrl: string, color: string | null = null): ShopPage | null {
  const scripts: string[] = [];
  const meta = new Map<string, string>();
  let inData = false;
  const parser = new Parser({
    onopentag(name, attributes) {
      if (name === "script" && attributes.type?.trim().toLowerCase() === "application/ld+json") {
        inData = true;
        scripts.push("");
      } else if (name === "meta") {
        const key = (attributes.property ?? attributes.name)?.toLowerCase();
        if (key && attributes.content && !meta.has(key)) meta.set(key, attributes.content);
      }
    },
    ontext(part) {
      if (inData) scripts[scripts.length - 1] += part;
    },
    onclosetag(name) {
      if (name === "script") inData = false;
    },
  });
  parser.end(html);

  let product: Json | null = null;
  for (const script of scripts) {
    try {
      product ??= findProduct(JSON.parse(script));
    } catch {
      // Broken data on a foreign page is the same as none.
    }
  }
  const isProduct = product || /^(og:)?product/.test(meta.get("og:type") ?? "") || meta.has("product:price:amount") || meta.has("og:price:amount");
  if (!isProduct) return null;
  const currency = meta.get("product:price:currency") ?? meta.get("og:price:currency");
  const secure = (address: unknown) => {
    const url = typeof address === "string" ? URL.parse(address, pageUrl) : null;
    if (url?.protocol === "http:") url.protocol = "https:";
    return url?.protocol === "https:" ? url.href : null;
  };
  const here = pageKey(pageUrl).page;
  const found = product && readProduct(product, (variants) =>
    variants.find((v) => color !== null && named(v.color, 80) === color) ?? variants.find((v) => { const url = secure(v.url); return url !== null && pageKey(url).page === here; }));
  const colors = new Map<string, string>();
  for (const variant of listOf(product?.hasVariant).filter(isObject)) {
    const name = named(variant.color, 80);
    if (name && !colors.has(name)) colors.set(name, secure(variant.url) ?? pageUrl);
  }
  const variants = colors.size > 1 ? [...colors].slice(0, MAX_VARIANTS).map(([name, url]) => ({ color: name, url })) : [];
  // The preview shows whatever colour the page opens with, so it cannot stand for a chosen one.
  const preview = color !== null && variants.length ? undefined : (meta.get("og:image:secure_url") ?? meta.get("og:image"));
  const price = currency === "EUR" ? toCents(meta.get("product:price:amount") ?? meta.get("og:price:amount")) : null;
  return {
    name: found?.name ?? text(meta.get("og:title"), 80),
    brand: found?.brand ?? text(meta.get("product:brand") ?? meta.get("og:brand"), 60),
    material: found?.material ?? text(meta.get("product:material"), 60),
    priceCents: found?.priceCents ?? price,
    color: found?.color ?? text(meta.get("product:color"), 80),
    sku: found?.sku ?? text(meta.get("product:mfr_part_no") ?? meta.get("product:retailer_item_id"), 60),
    gtin: found?.gtin ?? null,
    imageUrls: [...new Set([...(found?.images ?? []).slice(0, MAX_IMAGES), preview].map(secure).filter((url) => url !== null))],
    variants,
  };
}
