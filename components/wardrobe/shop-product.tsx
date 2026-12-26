"use client";
import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";
import { Choice, IconButton } from "@/components/ui";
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
  const t = useT();
  const name = useId();
  const at = pictures.findIndex((p) => p.picture === value);
  const go = (step: number) => onChange(pictures[(at + step + pictures.length) % pictures.length].picture);
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-small font-medium text-secondary">{legend}</legend>
      {at >= 0 && (
        <div className="mb-3">
          <img src={pictures[at].picture.url} alt={pictures[at].label} className="h-[min(22rem,50svh)] w-full rounded-image bg-tile object-contain p-2 shadow-image" />
          {pictures.length > 1 && (
            <div className="mt-1 flex items-center justify-between">
              <IconButton label={t("products.previousPicture")} onClick={() => go(-1)}><ChevronLeft aria-hidden className="size-6" /></IconButton>
              <p aria-live="polite" className="text-small text-muted">{t("products.pictureOf", { number: at + 1, count: pictures.length })}</p>
              <IconButton label={t("products.nextPicture")} onClick={() => go(1)}><ChevronRight aria-hidden className="size-6" /></IconButton>
            </div>
          )}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {pictures.map(({ picture, label }) => (
          <label key={picture.url} className="relative block aspect-4/5 border-2 border-transparent rounded-image bg-tile shadow-image p-1 hover:border-control has-checked:border-selected has-focus-visible:focus-ring">
            <input type="radio" name={name} checked={value === picture} onChange={() => onChange(picture)} aria-label={label} className="peer absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
            <img src={picture.url} alt="" className="size-full object-contain" />
            <span aria-hidden className="absolute right-0 top-0 hidden size-7 place-items-center rounded-badge bg-selected text-on-selected peer-checked:grid"><Check className="size-5" /></span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
