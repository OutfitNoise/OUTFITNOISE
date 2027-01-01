"use client";
import { ImageUp, Images } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button, buttonStyle, Choice, Field, Input, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say, saidOf, type Said } from "@/i18n/said";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES, categoryLabel } from "@/lib/domain/labels";
import { sameProduct } from "@/lib/domain/product";
import { shopUrl } from "@/lib/domain/shop-url";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";
import { ItemFields, NO_VALUES, toEdit, type ItemValues } from "./item-fields";
import { openPicture, type Picture } from "./outfit-draft";
import { fileButton, post } from "./piece-review";
import { openShopPictures, PictureChoice, ShopSummary, toProduct, VariantChoice, type ShopFacts } from "./shop-product";
import { shrinkPhoto } from "./upload";

/**
 * One product page becomes a garment, or adds to `item`. Nothing is stored before the person saves. A shop that refuses
 * leaves the form open, so the garment can still be entered by hand with the link and an own picture.
 */
export function LinkImport({ items, item, start, link: given, onDone, onOpen, onRecreate }: { items: WardrobeItem[]; item?: WardrobeItem; /** A page the person has just chosen: it is read at once. */ start?: string; /** A link from another app. Only filled in, because any website could send one. */ link?: string; onDone: () => void; onOpen?: (id: string) => void; /** The page shows a look that the person wants to recreate, not a product. */ onRecreate?: (url: string) => void }) {
  const t = useT();
  const router = useRouter();
  const [uploadKey] = useState(() => crypto.randomUUID());
  const [link, setLink] = useState(start ?? given ?? item?.shopUrl ?? "");
  const [shop, setShop] = useState<ShopFacts | null>(null);
  const [asked, setAsked] = useState("");
  const [shopPictures, setShopPictures] = useState<Picture[]>([]);
  const [own, setOwn] = useState<Picture | null>(null);
  const [picture, setPicture] = useState<Picture | null>(null);
  /** What the person typed. It stays when another link is read, what a shop said does not. */
  const [edits, setEdits] = useState<Partial<ItemValues>>({});
  const [busy, setBusy] = useState<"ask" | "save" | null>(null);
  const [error, setError] = useState<Said>("");
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const open = async (file: Blob) => {
    const opened = await openPicture(file);
    urls.current.push(opened.url);
    return opened;
  };

  const values: ItemValues = { ...NO_VALUES, name: shop?.name ?? "", brand: shop?.brand ?? "", material: shop?.material ?? "", ...edits, shopUrl: link };
  const set = (change: Partial<ItemValues>) => setEdits((before) => ({ ...before, ...change }));
  const url = shopUrl(link);
  const twin = url && items.find((g) => g.id !== item?.id && sameProduct(g, { shopUrl: url, product: asked === url ? shop : null }));

  async function ask(target: string, color: string | null = null) {
    setBusy("ask");
    setError("");
    try {
      const { pictures, ...facts } = await post<ShopFinding>("/api/shop", JSON.stringify({ url: target, color }), "products.shopOffline");
      const opened = await openShopPictures(pictures, open);
      setShop(facts);
      setShopPictures(opened);
      // An own picture that is already there stays the choice of the person.
      setPicture((now) => (now && now === own) || item ? (now === own ? now : null) : (opened[0] ?? null));
      setLink(target);
    } catch (e) {
      // The answer of an earlier link must not end up at this one.
      if (target !== asked) { setShop(null); setShopPictures([]); setPicture((now) => (now === own ? now : null)); }
      setError(saidOf(e, { key: "common.failedAgain" }));
    }
    setAsked(target);
    setBusy(null);
  }
  const started = useRef(false);
  useEffect(() => {
    if (!start || started.current) return;
    started.current = true;
    void ask(start);
  });
  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await open(file).then((opened) => { setOwn(opened); setPicture(opened); setError(""); }, (e: unknown) => setError(saidOf(e, { key: "wardrobe.photo.unreadable" })));
  }
  async function save() {
    setBusy("save");
    setError("");
    try {
      const body = new FormData();
      if (picture) body.set("photo", await shrinkPhoto(picture.file), "photo");
      const product = shop && toProduct(shop);
      if (item) {
        body.set("facts", JSON.stringify({ name: shop?.name ?? "", brand: shop?.brand ?? null, material: shop?.material ?? null, shopUrl: link, product }));
        await post(`/api/items/${item.id}/product`, body, "common.offline.unchanged");
      } else {
        body.set("uploadKey", uploadKey);
        body.set("category", values.category);
        body.set("found", JSON.stringify({ ...toEdit(values), product }));
        await post("/api/items", body, "products.itemOffline");
      }
      router.refresh();
      onDone();
    } catch (e) {
      setError(saidOf(e, { key: "common.failedAgain" }));
      setBusy(null);
    }
  }
  const pictures = [...shopPictures.map((p, i) => ({ picture: p, label: t("products.shopPictureNo", { number: i + 1 }) })), ...(own ? [{ picture: own, label: t("products.ownPicture") }] : [])];
  const current = asked !== "" && asked === url;
  const problem = item ? (shop ? "" : t("products.link.noData"))
    : !picture ? t("products.link.noPicture") : !values.category ? t("products.link.noCategory") : "";
  return (
    <div className="space-y-5">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (url && !busy) void ask(url); }}>
        <Field label={t("products.link.label")} hint={t(link.trim() && !url ? "products.link.invalid" : "products.link.hint")}>
          <Input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2000} value={link} placeholder={t("products.link.example")} disabled={busy !== null} onChange={(e) => setLink(e.target.value)} />
        </Field>
        <Button type="submit" look={current ? "quiet" : "primary"} className="w-full" busy={busy === "ask"} disabled={!url || busy !== null}>{t(current ? "products.link.readAgain" : "products.link.read")}</Button>
        {onRecreate && url && !(current && shop) && <Button className="w-full" disabled={busy !== null} onClick={() => onRecreate(url)}><Images aria-hidden className="size-5" />{t("products.link.recreate")}</Button>}
      </form>
      <div aria-live="polite" className="space-y-3">
        {error && <Message tone="error">{say(t, error)}</Message>}
        {twin && (
          <div className="space-y-2">
            <Message tone="warn">{t(item ? "products.twin" : "products.link.twinSecond", { name: garmentLabel(t, twin) })}</Message>
            {onOpen && <Button size="small" onClick={() => onOpen(twin.id)}>{t("products.link.viewTwin")}</Button>}
          </div>
        )}
        {current && shop && <ShopSummary shop={shop} />}
      </div>
      {current && (
        <fieldset disabled={busy !== null} className="min-w-0 space-y-5">
          <legend className="sr-only">{t("products.link.details")}</legend>
          {shop && <VariantChoice shop={shop} onChoose={(color, target) => void ask(shopUrl(target) ?? url!, color)} />}
          {pictures.length > 0 && <PictureChoice legend={t(item ? "products.link.replace" : "products.whichPicture")} pictures={pictures} value={picture} onChange={setPicture} />}
          <div className="flex flex-wrap gap-3">
            <label className={buttonStyle({ look: "quiet", className: `relative ${fileButton}` })}>
              <ImageUp aria-hidden className="size-5" />{t(own ? "products.link.ownOther" : "products.link.ownTake")}
              <input type="file" accept="image/*" onChange={(e) => void pick(e)} className="sr-only" data-testid="own-picture" />
            </label>
            {item && picture && <Button look="plain" onClick={() => setPicture(null)}>{t("products.link.keep")}</Button>}
          </div>
          {shopPictures.length > 0 && <p className="text-small text-muted">{t("products.link.rights")}</p>}
          {item ? <p className="text-small text-muted">{t("products.link.fills")}</p> : (
            <>
              <Choice legend={t("wardrobe.photo.what")} options={CATEGORIES.map((value) => ({ value, label: categoryLabel(t, value) }))} value={values.category || null} onChange={(category) => set({ category })} />
              <Field label={t("products.link.name")}><Input maxLength={80} value={values.name} onChange={(e) => set({ name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("wardrobe.form.brand")}><Input maxLength={60} value={values.brand} onChange={(e) => set({ brand: e.target.value })} /></Field>
                <Field label={t("products.link.size")}><Input maxLength={20} value={values.size} placeholder={t("products.optional")} onChange={(e) => set({ size: e.target.value })} /></Field>
              </div>
              <details className="border-y border-line">
                <summary className="min-h-11 py-2.5">{t("wardrobe.form.more")}</summary>
                <div className="pb-4 pt-1"><ItemFields values={values} set={set} omit={["name", "category", "brand", "size", "shopUrl"]} /></div>
              </details>
            </>
          )}
          {problem && <p role="status" className="text-small">{problem}</p>}
          <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={busy !== null || (!item && !!problem)} onClick={() => void save()}>{t(item ? "products.link.take" : twin ? "products.link.saveAnyway" : "products.link.save")}</Button>
        </fieldset>
      )}
    </div>
  );
}
