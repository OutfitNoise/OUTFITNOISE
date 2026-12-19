import { describe, expect, it } from "vitest";
import { likelyMatches } from "@/lib/domain/matches";
import { shopUrl } from "@/lib/domain/shop-url";
import { readShopPage, toCents } from "@/lib/shop/page";
import { garment } from "@/tests/support/wardrobe";

const PAGE = "https://shop.example/de/p/1";
const data = (value: unknown) => `<html><head><script type="application/ld+json">${typeof value === "string" ? value : JSON.stringify(value)}</script></head></html>`;

describe("readShopPage", () => {
  it("reads a product inside a graph and cleans markup out of its texts", () => {
    const html = data({ "@graph": [{ "@type": "BreadcrumbList" }, {
      "@type": ["Product"], name: "Jack &amp; Jones <b>Regenjacke</b>", brand: { "@type": "Brand", name: "Jack &amp; Jones" }, material: "100% Baumwolle",
      image: [{ "@type": "ImageObject", contentUrl: "//cdn.example/a.jpg" }], offers: [{ price: "1.299,00", priceCurrency: "EUR" }],
    }] });
    expect(readShopPage(html, PAGE)).toEqual({ name: "Jack & Jones Regenjacke", brand: "Jack & Jones", material: "100% Baumwolle", priceCents: 129900, imageUrl: "https://cdn.example/a.jpg", previewUrl: null });
  });

  it("takes picture and price of the first variant when the group has none", () => {
    const html = data({ "@type": "ProductGroup", name: "Sneaker", hasVariant: [{ "@type": "Product", name: "Sneaker 42", image: "/42.jpg", offers: { "@type": "AggregateOffer", lowPrice: 89.9, priceCurrency: "EUR" } }] });
    expect(readShopPage(html, PAGE)).toMatchObject({ name: "Sneaker", priceCents: 8990, imageUrl: "https://shop.example/42.jpg" });
  });

  it("falls back to preview tags when the structured data is broken", () => {
    const html = `${data("{kaputt")}<meta property="og:title" content="Wollmantel"><meta property="og:image" content="http://cdn.example/m.jpg"><meta property="product:price:amount" content="199"><meta property="product:price:currency" content="USD">`;
    expect(readShopPage(html, PAGE)).toEqual({ name: "Wollmantel", brand: null, material: null, priceCents: null, imageUrl: "https://cdn.example/m.jpg", previewUrl: "https://cdn.example/m.jpg" });
  });

  it("does not mistake a category page for a product", () => {
    expect(readShopPage('<meta property="og:type" content="website"><meta property="og:title" content="Schuhe für Herren"><meta property="og:image" content="/logo.png">', PAGE)).toBeNull();
    expect(readShopPage('<meta property="og:type" content="product"><meta property="og:title" content="Runner">', PAGE)).toMatchObject({ name: "Runner" });
  });

  it("drops picture addresses that are no web address", () => {
    for (const image of ["data:image/png;base64,AAAA", "file:///etc/passwd", "javascript:1"]) expect(readShopPage(data({ "@type": "Product", name: "x", image }), PAGE)!.imageUrl).toBeNull();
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

it("suggests garments of the same kind and colour, then those nobody described", () => {
  const own = [
    garment("navy", "pants", { layer: null, colorHex: "#1f2c4c" }), garment("beige", "pants", { layer: null, colorHex: "#cfb995" }),
    garment("shirt", "top", { layer: "base", colorHex: "#1f2c4c" }), garment("plain", "pants", { layer: null, colorHex: null, subcategory: "Chino" }),
    garment("blank", "pants", { layer: null }),
  ];
  const ids = (colorHex: string | null, subcategory: string | null) => likelyMatches({ category: "pants", colorHex, subcategory }, own).map((g) => g.id);
  expect(ids("#232f4b", "Chino")).toEqual(["plain", "navy", "blank"]);
  expect(ids("#b5302c", null)).toEqual(["blank"]);
});
