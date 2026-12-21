"use client";
import { ImageUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { Button, buttonStyle, Choice, Field, Input, Message } from "@/components/ui";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES } from "@/lib/domain/labels";
import { sameProduct } from "@/lib/domain/product";
import { shopUrl } from "@/lib/domain/shop-url";
import type { ItemCategory } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";
import { openPicture, type Picture } from "./outfit-draft";
import { fileButton, post } from "./piece-review";
import { openShopPictures, PictureChoice, ShopSummary, toProduct, VariantChoice, type ShopFacts } from "./shop-product";
import { shrinkPhoto } from "./upload";

/**
 * One product page becomes a garment, or adds to `item`. Nothing is stored before the person saves. A shop that refuses
 * leaves the form open, so the garment can still be entered by hand with the link and an own picture.
 */
export function LinkImport({ items, item, start, onDone, onOpen }: { items: WardrobeItem[]; item?: WardrobeItem; /** A page the person has just chosen: it is read at once. */ start?: string; onDone: () => void; onOpen?: (id: string) => void }) {
  const router = useRouter();
  const [uploadKey] = useState(() => crypto.randomUUID());
  const [link, setLink] = useState(start ?? item?.shopUrl ?? "");
  const [shop, setShop] = useState<ShopFacts | null>(null);
  const [asked, setAsked] = useState("");
  const [shopPictures, setShopPictures] = useState<Picture[]>([]);
  const [own, setOwn] = useState<Picture | null>(null);
  const [picture, setPicture] = useState<Picture | null>(null);
  const [category, setCategory] = useState<ItemCategory | null>(null);
  const [text, setText] = useState({ name: "", brand: "", size: "" });
  const [busy, setBusy] = useState<"ask" | "save" | null>(null);
  const [error, setError] = useState("");
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);
  const open = async (file: Blob) => {
    const opened = await openPicture(file);
    urls.current.push(opened.url);
    return opened;
  };

  const url = shopUrl(link);
  const twin = url && items.find((g) => g.id !== item?.id && sameProduct(g, { shopUrl: url, product: asked === url ? shop : null }));

  async function ask(target: string, color: string | null = null) {
    setBusy("ask");
    setError("");
    try {
      const { pictures, ...facts } = await post<ShopFinding>("/api/shop", JSON.stringify({ url: target, color }), "Keine Verbindung. Der Shop wurde nicht gefragt.");
      const opened = await openShopPictures(pictures, open);
      setShop(facts);
      setShopPictures(opened);
      // An own picture that is already there stays the choice of the person.
      setPicture((now) => (now && now === own) || item ? (now === own ? now : null) : (opened[0] ?? null));
      const before = shop;
      // Only what the shop itself had filled in follows to the next product.
      setText((now) => ({
        ...now,
        name: !now.name || now.name === before?.name ? (facts.name ?? "") : now.name,
        brand: !now.brand || now.brand === before?.brand ? (facts.brand ?? "") : now.brand,
      }));
      setLink(target);
    } catch (e) {
      // The answer of an earlier link must not end up at this one.
      if (target !== asked) { setShop(null); setShopPictures([]); setPicture((now) => (now === own ? now : null)); }
      setError((e as Error).message);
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
    await open(file).then((opened) => { setOwn(opened); setPicture(opened); setError(""); }, (e: Error) => setError(e.message));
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
        await post(`/api/items/${item.id}/product`, body, "Keine Verbindung. Es wurde nichts geändert.");
      } else {
        body.set("uploadKey", uploadKey);
        body.set("category", category!);
        body.set("found", JSON.stringify({ ...text, layer: null, subcategory: null, material: shop?.material ?? null, shopUrl: link, product, priceCents: null }));
        await post("/api/items", body, "Keine Verbindung. Das Teil wurde nicht gespeichert.");
      }
      router.refresh();
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  }
  const pictures = [...shopPictures.map((p, i) => ({ picture: p, label: `Shopbild ${i + 1}` })), ...(own ? [{ picture: own, label: "Eigenes Bild" }] : [])];
  const current = asked !== "" && asked === url;
  const problem = item ? (shop ? "" : "Der Shop hat keine Daten geliefert. Den Link kannst du trotzdem speichern.")
    : !picture ? "Es fehlt noch ein Bild." : !category ? "Sag noch, was es ist." : "";
  return (
    <div className="space-y-5">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (url && !busy) void ask(url); }}>
        <Field label="Link zur Produktseite" hint={link.trim() && !url ? "Das ist kein Link zu einer Shop-Seite. Kopiere ihn aus der Adresszeile." : "Dein Server ruft die Seite ab. Der Shop sieht nur dessen Adresse."}>
          <Input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2000} value={link} placeholder="shop.de/produkt" disabled={busy !== null} onChange={(e) => setLink(e.target.value)} />
        </Field>
        <Button type="submit" look={current ? "quiet" : "primary"} className="w-full" busy={busy === "ask"} disabled={!url || busy !== null}>{current ? "Noch einmal lesen" : "Produkt lesen"}</Button>
      </form>
      <div aria-live="polite" className="space-y-3">
        {error && <Message tone="error">{error}</Message>}
        {twin && (
          <div className="space-y-2">
            <Message tone="warn">Dieses Produkt liegt schon in deinem Closet: „{garmentLabel(twin)}“.{!item && " Speichern legt ein zweites an."}</Message>
            {onOpen && <Button size="small" onClick={() => onOpen(twin.id)}>Vorhandenes ansehen</Button>}
          </div>
        )}
        {current && shop && <ShopSummary shop={shop} />}
      </div>
      {current && (
        <fieldset disabled={busy !== null} className="min-w-0 space-y-5">
          <legend className="sr-only">Angaben zum Produkt</legend>
          {shop && <VariantChoice shop={shop} onChoose={(color, target) => void ask(shopUrl(target) ?? url!, color)} />}
          {pictures.length > 0 && <PictureChoice legend={item ? "Neues Bild? Es ersetzt dein bisheriges." : "Welches Bild?"} pictures={pictures} value={picture} onChange={setPicture} />}
          <div className="flex flex-wrap gap-3">
            <label className={buttonStyle({ look: "quiet", className: `relative ${fileButton}` })}>
              <ImageUp aria-hidden className="size-5" />{own ? "Anderes eigenes Bild" : "Eigenes Bild nehmen"}
              <input type="file" accept="image/*" onChange={(e) => void pick(e)} className="sr-only" data-testid="own-picture" />
            </label>
            {item && picture && <Button look="plain" onClick={() => setPicture(null)}>Bisheriges Bild behalten</Button>}
          </div>
          {shopPictures.length > 0 && <p className="text-small text-muted">Shopbilder sind meist geschützt. Sie liegen nur in deinem Closet, gib sie nicht weiter.</p>}
          {item ? <p className="text-small text-muted">Name, Marke, Material und Farbe kommen nur dorthin, wo du selbst noch nichts eingetragen hast.</p> : (
            <>
              <Choice legend="Was ist das?" options={CATEGORIES} value={category} onChange={setCategory} />
              <Field label="Name"><Input maxLength={80} value={text.name} onChange={(e) => setText({ ...text, name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Marke"><Input maxLength={60} value={text.brand} onChange={(e) => setText({ ...text, brand: e.target.value })} /></Field>
                <Field label="Deine Größe"><Input maxLength={20} value={text.size} placeholder="freiwillig" onChange={(e) => setText({ ...text, size: e.target.value })} /></Field>
              </div>
            </>
          )}
          {problem && <p role="status" className="text-small">{problem}</p>}
          <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={busy !== null || (!item && !!problem)} onClick={() => void save()}>{item ? "Übernehmen" : twin ? "Trotzdem speichern" : "Teil speichern"}</Button>
        </fieldset>
      )}
    </div>
  );
}
