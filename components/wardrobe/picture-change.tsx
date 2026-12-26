"use client";
import { ImageUp, Store } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button, buttonStyle, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say, saidOf, type Said } from "@/i18n/said";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";
import { openPicture, type Picture } from "./outfit-draft";
import { fileButton, post } from "./piece-review";
import { openShopPictures, PictureChoice, VariantChoice, type ShopFacts } from "./shop-product";
import { shrinkPhoto } from "./upload";

/** Another picture for a garment: an own one, or one from the page it was bought on. Nothing else about the garment changes. */
export function PictureChange({ item, onDone }: { item: WardrobeItem; onDone: () => void }) {
  const t = useT();
  const router = useRouter();
  const [own, setOwn] = useState<Picture | null>(null);
  const [shop, setShop] = useState<ShopFacts | null>(null);
  const [shopPictures, setShopPictures] = useState<Picture[]>([]);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [busy, setBusy] = useState<"ask" | "save" | null>(null);
  const [error, setError] = useState<Said>("");
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const open = async (file: Blob) => {
    const opened = await openPicture(file);
    urls.current.push(opened.url);
    return opened;
  };
  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) await open(file).then((opened) => { setOwn(opened); setPicture(opened); setError(""); }, (e: unknown) => setError(saidOf(e, { key: "wardrobe.photo.unreadable" })));
  }
  async function ask(url: string, color: string | null) {
    setBusy("ask");
    setError("");
    try {
      const { pictures, ...facts } = await post<ShopFinding>("/api/shop", JSON.stringify({ url, color }), "products.shopOffline");
      const opened = await openShopPictures(pictures, open);
      setShop(facts);
      setShopPictures(opened);
      setPicture((now) => (now === own ? now : null));
      if (!opened.length) setError({ key: "wardrobe.picture.none" });
    } catch (e) {
      setError(saidOf(e, { key: "common.failedAgain" }));
    }
    setBusy(null);
  }
  async function save() {
    if (!picture) return;
    setBusy("save");
    setError("");
    try {
      const body = new FormData();
      body.set("photo", await shrinkPhoto(picture.file), "photo");
      await post(`/api/items/${item.id}/photo`, body, "common.offline.unchanged");
      router.refresh();
      onDone();
    } catch (e) {
      setError(saidOf(e, { key: "common.failedAgain" }));
      setBusy(null);
    }
  }
  const pictures = [...(own ? [{ picture: own, label: t("products.ownPicture") }] : []), ...shopPictures.map((p, i) => ({ picture: p, label: t("products.shopPictureNo", { number: i + 1 }) }))];
  return (
    <fieldset disabled={busy !== null} className="min-w-0 space-y-5">
      <legend className="sr-only">{t("wardrobe.picture.title")}</legend>
      <p className="text-small text-muted">{t(item.hasCutout || item.crop ? "wardrobe.picture.textEdited" : "wardrobe.picture.text")}</p>
      <div className="flex flex-wrap gap-3">
        <label className={buttonStyle({ look: "quiet", className: `relative ${fileButton}` })}>
          <ImageUp aria-hidden className="size-5" />{t(own ? "products.link.ownOther" : "wardrobe.picture.upload")}
          <input type="file" accept="image/*" onChange={(e) => void pick(e)} className="sr-only" data-testid="new-picture" />
        </label>
        {item.shopUrl && <Button busy={busy === "ask"} onClick={() => void ask(item.shopUrl!, shop?.color ?? item.product?.color ?? null)}>{busy !== "ask" && <Store aria-hidden className="size-5" />}{t("wardrobe.picture.fromShop")}</Button>}
      </div>
      <div aria-live="polite">{error && <Message tone="error">{say(t, error)}</Message>}</div>
      {shop && <VariantChoice shop={shop} onChoose={(color, url) => void ask(url, color)} />}
      {pictures.length > 0 && <PictureChoice legend={t("products.whichPicture")} pictures={pictures} value={picture} onChange={setPicture} />}
      {shopPictures.length > 0 && <p className="text-small text-muted">{t("products.link.rights")}</p>}
      <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={!picture || busy !== null} onClick={() => void save()}>{t("wardrobe.picture.save")}</Button>
    </fieldset>
  );
}
