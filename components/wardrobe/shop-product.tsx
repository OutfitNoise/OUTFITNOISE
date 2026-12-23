"use client";
import { Check } from "lucide-react";
import { useId } from "react";
import { Choice } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { ProductFacts } from "@/lib/domain/product";
import { wordFor } from "@/lib/domain/words";
import type { ShopFinding } from "@/lib/shop/look-up";
import type { Picture } from "./outfit-draft";

export type ShopFacts = Omit<ShopFinding, "pictures">;
/** What is kept of the page next to the garment itself. */
export const toProduct = ({ name, sku, gtin, color, priceCents }: ShopFacts): Omit<ProductFacts, "readAt"> => ({ name, sku, gtin, color, priceCents });
export const openShopPictures = (pictures: string[], open: (file: Blob) => Promise<Picture>) =>
  Promise.all(pictures.map((data) => open(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: "image/webp" }))));

export function ShopSummary({ shop }: { shop: ShopFacts }) {
  const t = useT();
  const format = useFormat();
  const facts = [shop.name, shop.brand, shop.color, shop.material && wordFor(t, "materials", shop.material), shop.sku && t("products.shop.sku", { number: shop.sku }), shop.priceCents && t("products.shop.price", { price: format.price(shop.priceCents) })].filter(Boolean);
  return <p className="break-words text-small text-muted">{facts.length ? t("products.shop.from", { facts: facts.join(" · ") }) : t("products.shop.none")}</p>;
}

/** Another colour is another page, so choosing one asks the shop again. */
export function VariantChoice({ shop, onChoose }: { shop: ShopFacts; onChoose: (color: string, url: string) => void }) {
  const t = useT();
  return shop.variants.length > 0 && (
    <Choice legend={t("products.shop.variant")} options={shop.variants.map((v) => ({ value: v.color, label: v.color }))} value={shop.color} onChange={(color) => onChoose(color, shop.variants.find((v) => v.color === color)!.url)} />
  );
}

export function PictureChoice({ legend, pictures, value, onChange }: { legend: string; pictures: { picture: Picture; label: string }[]; value: Picture | null; onChange: (picture: Picture) => void }) {
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-small font-medium text-secondary">{legend}</legend>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {pictures.map(({ picture, label }) => (
          <label key={picture.url} className="relative block aspect-4/5 border-2 border-transparent bg-tile p-1 hover:border-control has-checked:border-ink has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus">
            <input type="radio" name={name} checked={value === picture} onChange={() => onChange(picture)} aria-label={label} className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
            <img src={picture.url} alt="" className="size-full object-contain" />
            <span aria-hidden className="absolute right-0 top-0 hidden size-7 place-items-center bg-ink text-background peer-checked:grid"><Check className="size-5" /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
