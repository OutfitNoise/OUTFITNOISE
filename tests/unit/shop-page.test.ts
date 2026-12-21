import { describe, expect, it } from "vitest";
import { sameProduct } from "@/lib/domain/product";
import { shopUrl } from "@/lib/domain/shop-url";
import { readShopPage, toCents } from "@/lib/shop/page";

const PAGE = "https://shop.example/de/p/1";
const data = (value: unknown) => `<html><head><script type="application/ld+json">${typeof value === "string" ? value : JSON.stringify(value)}</script></head></html>`;

describe("readShopPage", () => {
  it("reads a product inside a graph and cleans markup out of its texts", () => {
    const html = data({ "@graph": [{ "@type": "BreadcrumbList" }, {
      "@type": ["Product"], name: "Jack &amp; Jones <b>Regenjacke</b>", brand: { "@type": "Brand", name: "Jack &amp; Jones" }, material: "100% Baumwolle",
      image: [{ "@type": "ImageObject", contentUrl: "//cdn.example/a.jpg" }], offers: [{ price: "1.299,00", priceCurrency: "EUR" }],
    }] });
    expect(readShopPage(html, PAGE)).toEqual({ name: "Jack & Jones Regenjacke", brand: "Jack & Jones", material: "100% Baumwolle", priceCents: 129900, color: null, sku: null, gtin: null, imageUrls: ["https://cdn.example/a.jpg"], variants: [] });
  });

  it("takes picture and price of the first variant when the group has none", () => {
    const html = data({ "@type": "ProductGroup", name: "Sneaker", hasVariant: [{ "@type": "Product", name: "Sneaker 42", image: "/42.jpg", offers: { "@type": "AggregateOffer", lowPrice: 89.9, priceCurrency: "EUR" } }] });
    expect(readShopPage(html, PAGE)).toMatchObject({ name: "Sneaker", priceCents: 8990, imageUrls: ["https://shop.example/42.jpg"] });
  });

  const variant = (color: string, size: string, price: number) => ({
    "@type": "Product", name: `Hoodie ${color} ${size}`, color, size, sku: `H-${color}-${size}`, gtin13: size === "M" ? "4006381333931" : "4006381333948",
    image: [`/${color}-1.jpg`, `/${color}-2.jpg`], url: `/p/hoodie-${color.toLowerCase()}`, offers: { price, priceCurrency: "EUR" },
  });
  const group = data({ "@type": "ProductGroup", name: "Hoodie", productGroupID: "H-1", hasVariant: [variant("Schwarz", "M", 60), variant("Schwarz", "L", 60), variant("Rot", "M", 45)] })
    + '<meta property="og:image" content="/Schwarz-gross.jpg">';

  it("keeps the facts of one colour together and offers the others", () => {
    const black = readShopPage(group, PAGE)!;
    expect(black).toMatchObject({ name: "Hoodie", color: "Schwarz", priceCents: 6000, variants: [{ color: "Schwarz", url: "https://shop.example/p/hoodie-schwarz" }, { color: "Rot", url: "https://shop.example/p/hoodie-rot" }] });
    // Two sizes, two numbers: neither can be claimed for the garment.
    expect(black).toMatchObject({ sku: "H-1", gtin: null });
    const red = { color: "Rot", priceCents: 4500, sku: "H-Rot-M", gtin: "4006381333931", imageUrls: ["https://shop.example/Rot-1.jpg", "https://shop.example/Rot-2.jpg"] };
    expect(readShopPage(group, PAGE, "Rot")).toMatchObject(red);
    expect(readShopPage(group, "https://www.shop.example/p/hoodie-rot/?utm_source=mail")).toMatchObject({ color: "Rot", sku: "H-Rot-M" });
  });

  it("falls back to preview tags when the structured data is broken", () => {
    const html = `${data("{kaputt")}<meta property="og:title" content="Wollmantel"><meta property="og:image" content="http://cdn.example/m.jpg"><meta property="product:price:amount" content="199"><meta property="product:price:currency" content="USD">`;
    expect(readShopPage(html, PAGE)).toEqual({ name: "Wollmantel", brand: null, material: null, priceCents: null, color: null, sku: null, gtin: null, imageUrls: ["https://cdn.example/m.jpg"], variants: [] });
  });

  it("does not mistake a category page for a product", () => {
    expect(readShopPage('<meta property="og:type" content="website"><meta property="og:title" content="Schuhe für Herren"><meta property="og:image" content="/logo.png">', PAGE)).toBeNull();
    expect(readShopPage('<meta property="og:type" content="product"><meta property="og:title" content="Runner">', PAGE)).toMatchObject({ name: "Runner" });
  });

  it("drops picture addresses that are no web address", () => {
    for (const image of ["data:image/png;base64,AAAA", "file:///etc/passwd", "javascript:1"]) expect(readShopPage(data({ "@type": "Product", name: "x", image }), PAGE)!.imageUrls).toEqual([]);
  });
});

it("understands the usual spellings of a price", () => {
  expect(["49.95", "49,95 €", "1.299,00", "1,299.00", "1.299", 49.9, "49", "gratis", "", 0].map(toCents)).toEqual([4995, 4995, 129900, 129900, 129900, 4990, 4900, null, null, null]);
});

it("normalises shop links and refuses everything else", () => {
  expect(shopUrl(" www.shop.example/p?x=1#a ")).toBe("https://www.shop.example/p?x=1");
  expect(shopUrl("http://shop.example/p")).toBe("https://shop.example/p");
  for (const bad of ["", "Jacke", "javascript:alert(1)", "ftp://shop.example/", "https://a:b@shop.example", "https://shop.example:99"]) expect(shopUrl(bad), bad).toBeNull();
});

it("knows a product again, but not in another colour", () => {
  const at = (shopUrl: string, product: Partial<{ sku: string; gtin: string; color: string }> | null = null) => ({ shopUrl, product: product && { sku: null, gtin: null, color: null, ...product } });
  const page = "https://shop.example/p/1?farbe=rot";
  expect(sameProduct(at(page), at("https://www.shop.example/p/1/?utm_source=x&farbe=rot&gclid=1"))).toBe(true);
  expect(sameProduct(at(page), at("https://shop.example/p/1?farbe=blau"))).toBe(false);
  expect(sameProduct(at(page, { color: "Rot" }), at(page, { color: "Blau" }))).toBe(false);
  expect(sameProduct(at(page, { sku: "A-1" }), at("https://shop.example/sale/1", { sku: "a1" }))).toBe(true);
  expect(sameProduct(at(page, { sku: "1" }), at("https://anders.example/x", { sku: "1" }))).toBe(false);
  expect(sameProduct(at(page, { gtin: "4006381333931" }), at("https://anders.example/x", { gtin: "4006381333931" }))).toBe(true);
});
