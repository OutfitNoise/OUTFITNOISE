"use client";
import { Camera, Check, ImageUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, Field, Input, Message, Select } from "@/components/ui";
import type { ScannedGarment } from "@/lib/ai/schemas";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES } from "@/lib/domain/labels";
import { likelyMatches } from "@/lib/domain/matches";
import { shopUrl } from "@/lib/domain/shop-url";
import type { ItemCategory } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";
import { CropSliders, FULL } from "./crop-editor";
import { changeDraft, discardDraft, isCurrent, patchPiece as patch, pictureUrl, useOutfitDraft, type Picture, type Piece, type Source } from "./outfit-draft";
import { shrinkPhoto } from "./upload";

const VERDICTS = [{ value: "new", label: "Neu" }, { value: "owned", label: "Habe ich schon" }, { value: "skip", label: "Weglassen" }] as const;
const SOURCE: Record<Source, string> = { photo: "Dein Foto", shop: "Shopbild", own: "Eigenes Bild" };
const euro = (cents: number) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const fileButton = "cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent";

async function post<T>(url: string, body: BodyInit, offline: string): Promise<T> {
  const response = await fetch(url, { method: "POST", body }).catch(() => { throw new Error(offline); });
  const answer = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !answer) throw new Error(answer?.error ?? "Das hat nicht geklappt. Versuch es noch einmal.");
  return answer;
}

const toPiece = (found: ScannedGarment, items: WardrobeItem[]): Piece => {
  const category = found.category.value;
  const matches = category ? likelyMatches({ category, subcategory: found.subcategory.value, colorHex: found.color.value?.hex ?? null }, items) : [];
  return {
    key: crypto.randomUUID(), found, matches,
    // With a lookalike in the wardrobe only the person can tell, so nothing is chosen for them.
    verdict: matches.length ? null : "new",
    category, layer: found.layer.value ?? "base", subcategory: found.subcategory.value ?? "", brand: found.brand.value ?? "", link: "",
    crop: found.crop ?? FULL, source: "photo", shopPicture: null, ownPicture: null, shop: null, asking: false, note: null, saving: "no",
  };
};

/** One photo becomes several garments. Everything stays in the draft in memory until the person saves. */
export function OutfitScan({ owner, receiver, items, onDone }: { owner: string; receiver: string; items: WardrobeItem[]; onDone: () => void }) {
  const router = useRouter();
  const { photo, pieces, busy, error } = useOutfitDraft(owner);
  const [discarding, setDiscarding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (pieces) heading.current?.focus(); }, [!pieces]); // eslint-disable-line react-hooks/exhaustive-deps

  async function open(file: Blob): Promise<Picture> {
    const size = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
    if (!size) throw new Error("Dieses Bild kann dein Browser nicht lesen. Nimm ein Foto als JPEG, PNG oder WebP.");
    const aspect = size.width / size.height;
    size.close();
    return { file, url: pictureUrl(file), aspect };
  }

  async function pick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    discardDraft();
    await open(file).then((picture) => changeDraft({ owner, photo: picture }), (e: Error) => changeDraft({ owner, error: e.message }));
  }
  async function scan() {
    if (!photo) return;
    changeDraft({ busy: "scan", error: "" });
    try {
      const body = new FormData();
      body.set("photo", await shrinkPhoto(photo.file), "photo");
      const { garments } = await post<{ garments: ScannedGarment[] }>("/api/outfit-scan", body, "Keine Verbindung. Dein Foto wurde nicht gelesen.");
      if (!isCurrent(photo)) return;
      if (garments.length) changeDraft({ busy: null, pieces: garments.map((g) => toPiece(g, items)) });
      else throw new Error("Auf diesem Foto ist kein Kleidungsstück zu erkennen. Nimm ein Foto, auf dem das ganze Outfit zu sehen ist.");
    } catch (e) {
      if (isCurrent(photo)) changeDraft({ busy: null, error: (e as Error).message });
    }
  }
  async function askShop(piece: Piece) {
    patch(piece.key, { asking: true, note: null });
    try {
      const { picture, ...shop } = await post<ShopFinding>("/api/shop", JSON.stringify({ url: piece.link }), "Keine Verbindung. Der Shop wurde nicht gefragt.");
      const shopPicture = picture ? await open(new Blob([Uint8Array.from(atob(picture), (c) => c.charCodeAt(0))], { type: "image/webp" })) : null;
      patch(piece.key, (p) => ({
        asking: false, shop, shopPicture, source: shopPicture ? "shop" : p.source === "shop" ? "photo" : p.source,
        brand: p.brand || (shop.brand ?? ""),
        note: shopPicture ? null : { tone: "ok", text: "Die Seite hat kein lesbares Bild. Es bleibt beim Bild aus deinem Foto." },
      }));
    } catch (e) {
      patch(piece.key, { asking: false, note: { tone: "error", text: (e as Error).message } });
    }
  }
  async function ownPicture(piece: Piece, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await open(file).then((picture) => patch(piece.key, { ownPicture: picture, source: "own", note: null }), (e: Error) => patch(piece.key, { note: { tone: "error", text: e.message } }));
  }
  async function save() {
    if (!pieces || !photo) return;
    changeDraft({ busy: "save" });
    for (const piece of pieces.filter((p) => p.verdict === "new" && p.saving !== "done")) {
      patch(piece.key, { saving: "busy", error: undefined });
      try {
        const body = new FormData();
        body.set("uploadKey", piece.key);
        body.set("category", piece.category!);
        // The cut happens here, so nothing but the garment is stored: no face, no room.
        const picture = { photo, shop: piece.shopPicture, own: piece.ownPicture }[piece.source] ?? photo;
        body.set("photo", await shrinkPhoto(picture.file, piece.source === "photo" ? piece.crop : undefined), "photo");
        body.set("found", JSON.stringify({
          analysis: piece.found, name: piece.shop?.name ?? "", layer: piece.category === "top" ? piece.layer : null, subcategory: piece.subcategory,
          material: piece.shop?.material ?? piece.found.material.value, brand: piece.brand, shopUrl: piece.link, priceCents: piece.shop?.priceCents ?? null,
        }));
        await post("/api/items", body, "Keine Verbindung. Dieses Teil wurde nicht gespeichert.");
        patch(piece.key, { saving: "done" });
      } catch (e) {
        patch(piece.key, { saving: "failed", error: (e as Error).message });
      }
    }
    if (isCurrent(photo)) changeDraft({ busy: null });
    router.refresh();
  }

  if (!pieces) {
    return (
      <div className="space-y-5">
        {photo && <img src={photo.url} alt="Dein Outfit-Foto" className="mx-auto max-h-80 rounded-2xl" />}
        <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: `relative w-full ${fileButton}` })}>
          <Camera aria-hidden className="size-5" />{photo ? "Anderes Foto" : "Foto vom ganzen Outfit"}
          <input type="file" accept="image/*" onChange={pick} disabled={!!busy} className="sr-only" data-testid="outfit-photo" />
        </label>
        {photo && (
          <>
            <p className="text-small text-muted">Das Foto geht an <strong className="font-medium text-ink">{receiver}</strong>. Was dort damit passiert, regelt dieser Anbieter. Garderobe speichert nur die Ausschnitte der Teile, die du übernimmst.</p>
            <Button look="primary" size="tall" className="w-full" busy={busy === "scan"} disabled={!!busy} onClick={scan}>{busy === "scan" ? "Teile werden gesucht …" : "Senden und Teile finden"}</Button>
          </>
        )}
        <div aria-live="polite">{busy === "scan" && <p className="text-small text-muted">Das dauert je nach Anbieter bis zu zwei Minuten. Du kannst das Fenster schließen, das Ergebnis wartet im Schrank.</p>}{error && <Message tone="error">{error}</Message>}</div>
      </div>
    );
  }

  const fresh = pieces.filter((p) => p.verdict === "new");
  const unsaved = fresh.filter((p) => p.saving !== "done");
  const missing = pieces.filter((p) => p.verdict === null).length;
  const problem = missing ? `Entscheide noch bei ${missing === 1 ? "einem Teil" : `${missing} Teilen`}.`
    : unsaved.some((p) => !p.category) ? "Bei einem Teil fehlt die Kategorie."
    : unsaved.some((p) => p.link.trim() && !shopUrl(p.link)) ? "Ein Shop-Link ist nicht lesbar. Kopiere ihn aus der Adresszeile." : "";
  return (
    <div>
      <h3 ref={heading} tabIndex={-1} className="font-medium outline-none">{pieces.length === 1 ? "Ein Teil gefunden" : `${pieces.length} Teile gefunden`}</h3>
      <ul className="divide-y divide-line">
        {pieces.map((p) => <PieceCard key={p.key} piece={p} photo={photo!} locked={busy === "save"} change={(c) => patch(p.key, c)} onShop={() => void askShop(p)} onPicture={(e) => void ownPicture(p, e)} />)}
      </ul>
      <div className="space-y-3 pt-2" aria-live="polite">
        {unsaved.length > 0 || missing > 0 ? (
          <>
            {problem && <p className="text-small">{problem}</p>}
            <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={!!busy || !!problem || pieces.some((p) => p.asking)} onClick={save}>{unsaved.length === 1 ? "1 Teil speichern" : `${unsaved.length} Teile speichern`}</Button>
            {discarding ? (
              <div role="alertdialog" aria-label="Ergebnis verwerfen" className="space-y-3">
                <p>Ergebnis verwerfen? Für ein neues braucht es wieder eine KI-Anfrage.</p>
                <div className="flex flex-wrap gap-3">
                  <Button autoFocus onClick={() => setDiscarding(false)}>Behalten</Button>
                  <Button look="danger" onClick={() => { setDiscarding(false); discardDraft(); }}>Verwerfen</Button>
                </div>
              </div>
            ) : <Button look="plain" className="w-full" disabled={!!busy} onClick={() => setDiscarding(true)}>Ergebnis verwerfen</Button>}
          </>
        ) : (
          <>
            <Message tone="ok">{fresh.length === 0 ? "Nichts zu speichern." : fresh.length === 1 ? "1 Teil liegt jetzt im Schrank." : `${fresh.length} Teile liegen jetzt im Schrank.`}</Message>
            <Button look="primary" size="tall" className="w-full" onClick={() => { discardDraft(); onDone(); }}>Fertig</Button>
          </>
        )}
      </div>
    </div>
  );
}

function PieceCard({ piece, photo, locked, change, onShop, onPicture }: {
  piece: Piece; photo: Picture; locked: boolean; change: (change: Partial<Piece>) => void; onShop: () => void; onPicture: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const { found } = piece;
  const title = garmentLabel({ name: "", subcategory: piece.subcategory.trim() || null, colorName: found.color.value?.name ?? null, category: piece.category ?? "accessory", layer: piece.layer });
  const label = piece.category || piece.subcategory.trim() ? title : "Unbekanntes Teil";
  const picture = { photo, shop: piece.shopPicture, own: piece.ownPicture }[piece.source] ?? photo;
  const sources = (["photo", "shop", "own"] as const).filter((s) => s === "photo" || (s === "shop" ? piece.shopPicture : piece.ownPicture));
  const [typeKnown, brandKnown] = [found.subcategory.value !== null, found.brand.value !== null];
  const category = (
    <Field label="Kategorie">
      <Select value={piece.category ?? ""} onChange={(e) => change({ category: e.target.value as ItemCategory })}>
        <option value="" disabled>Was ist das?</option>
        {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
      </Select>
    </Field>
  );
  const type = <Field label="Art"><Input maxLength={60} value={piece.subcategory} placeholder="zum Beispiel Regenjacke" onChange={(e) => change({ subcategory: e.target.value })} /></Field>;
  const brand = <Field label="Marke" hint={brandKnown ? "Auf dem Foto gelesen." : undefined}><Input maxLength={60} value={piece.brand} placeholder="freiwillig" onChange={(e) => change({ brand: e.target.value })} /></Field>;
  return (
    <li className="py-5">
      <fieldset disabled={locked} className="min-w-0">
        <legend className="sr-only">{label}</legend>
        <div className="flex gap-4">
          <span className="h-36 w-28 shrink-0 rounded-xl bg-surface p-1.5"><GarmentPicture piece={{ mediaId: null, src: picture.url, cutout: false, aspect: picture.aspect, crop: piece.source === "photo" ? piece.crop : null, colorHex: null, label }} eager /></span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium hyphens-auto break-words">{label}</p>
            {piece.saving === "done" ? <p className="flex items-center gap-2 text-ok"><Check aria-hidden className="size-5" />Gespeichert</p>
              : piece.saving === "busy" ? <p className="text-muted">Wird gespeichert …</p>
              : <Choice legend={`${label}: übernehmen?`} hideLegend options={VERDICTS} value={piece.verdict} onChange={(verdict) => change({ verdict })} />}
            {piece.saving === "failed" && <Message tone="error">{piece.error}</Message>}
          </div>
        </div>
        {piece.saving !== "done" && piece.matches.length > 0 && piece.verdict !== "skip" && (
          <div className="mt-3">
            <p className="text-small">Ist es eines davon aus deinem Schrank?</p>
            <ul className="mt-1 flex gap-3">
              {piece.matches.map((g) => (
                <li key={g.id} className="w-20 text-small">
                  <span className="block h-20 rounded-tile bg-surface p-1"><GarmentPicture piece={{ mediaId: g.mediaId, cutout: g.hasCutout, aspect: g.aspect, crop: g.crop, colorHex: g.colorHex, label: "" }} eager /></span>
                  <span className="line-clamp-2 hyphens-auto break-words">{garmentLabel(g)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {piece.verdict === "new" && piece.saving !== "done" && (
          <div className="mt-4 space-y-4">
            {!found.category.value && category}
            {!typeKnown && type}
            {!brandKnown && brand}
            <div>
              <Field label="Link zum Shop"><Input inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2000} value={piece.link} placeholder="freiwillig" onChange={(e) => change({ link: e.target.value, note: null })} /></Field>
              {piece.link.trim() && <Button size="small" className="mt-2" busy={piece.asking} disabled={piece.asking || !shopUrl(piece.link)} onClick={onShop}>Bild und Daten vom Shop holen</Button>}
              <div aria-live="polite" className="mt-2">
                {piece.note && <Message tone={piece.note.tone}>{piece.note.text}</Message>}
                {piece.shop && <p className="text-small text-muted">Aus dem Shop: {[piece.shop.name, piece.shop.brand, piece.shop.material, piece.shop.priceCents && euro(piece.shop.priceCents)].filter(Boolean).join(" · ") || "keine Angaben"}</p>}
              </div>
            </div>
            {sources.length > 1 && <Choice legend="Welches Bild?" options={sources.map((s) => ({ value: s, label: SOURCE[s] }))} value={piece.source} onChange={(source) => change({ source })} />}
            <details>
              <summary className="min-h-11 py-2.5 text-small">Angaben und Bild ändern</summary>
              <div className="space-y-4 pb-2">
                {found.category.value && category}
                {piece.category === "top" && <Field label="Getragen als"><Select value={piece.layer} onChange={(e) => change({ layer: e.target.value as "base" | "mid" })}><option value="base">Direkt auf der Haut</option><option value="mid">Schicht darüber</option></Select></Field>}
                {typeKnown && type}
                {brandKnown && brand}
                {piece.source === "photo" && <CropSliders crop={piece.crop} onChange={(crop) => change({ crop })} />}
                <label className={buttonStyle({ look: "quiet", className: `relative ${fileButton}` })}>
                  <ImageUp aria-hidden className="size-5" />Anderes Bild wählen
                  <input type="file" accept="image/*" onChange={onPicture} className="sr-only" aria-label={`Anderes Bild für ${label} wählen`} />
                </label>
              </div>
            </details>
          </div>
        )}
      </fieldset>
    </li>
  );
}
