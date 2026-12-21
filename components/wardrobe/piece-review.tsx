"use client";
import { Check, ImageUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { decideAction } from "@/app/actions/rating";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, Field, Input, Message, Select } from "@/components/ui";
import type { ScannedGarment } from "@/lib/ai/schemas";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES } from "@/lib/domain/labels";
import { sameProduct } from "@/lib/domain/product";
import { foundFacts, itemFacts, recognize } from "@/lib/domain/recognize";
import { SEARCH_LIMITS, searchWords } from "@/lib/domain/product-search";
import { shopUrl } from "@/lib/domain/shop-url";
import type { ItemCategory } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";
import { CropSliders, FULL } from "./crop-editor";
import type { Draft, DraftStore, Picture, Piece, Source } from "./outfit-draft";
import { newSearch, runSearch, SearchPanel, type SearchState } from "./product-search";
import { openShopPictures, PictureChoice, ShopSummary, toProduct, VariantChoice } from "./shop-product";
import { shrinkPhoto } from "./upload";

const VERDICTS = [{ value: "new", label: "Neu" }, { value: "owned", label: "Habe ich schon" }, { value: "skip", label: "Weglassen" }] as const;
const CHECK_VERDICTS = [...VERDICTS, { value: "never", label: "Nie wieder fragen" }] as const;
const SOURCE: Record<Source, string> = { photo: "Dein Foto", shop: "Shopbild", own: "Eigenes Bild" };
export const fileButton = "cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus";
export const itemPicture = (g: WardrobeItem) => ({ mediaId: g.mediaId, cutout: g.hasCutout, aspect: g.aspect, crop: g.crop, colorHex: g.colorHex, label: "" });

export async function post<T>(url: string, body: BodyInit, offline: string): Promise<T> {
  const response = await fetch(url, { method: "POST", body }).catch(() => { throw new Error(offline); });
  const answer = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !answer) throw new Error(answer?.error ?? "Das hat nicht geklappt. Versuch es noch einmal.");
  return answer;
}

/** What the comparison of pictures says about a garment. `match` null: it is none of the lookalikes. */
export const comparedHint = (match: WardrobeItem | null) =>
  match ? `Der Bildvergleich meint: Es ist „${garmentLabel(match)}“. Stimmt das?` : "Der Bildvergleich meint: Es ist keines davon.";
/** `candidates` are the own garments it could be; without them they are looked up by what is visible. */
export const toPiece = (found: ScannedGarment, items: WardrobeItem[], index: number, candidates?: string[]): Piece => {
  const ids = candidates ?? recognize([foundFacts(found)], items.map((g) => ({ id: g.id, facts: itemFacts(g) })), [])[0].candidateIds;
  const matches = ids.flatMap((id) => items.find((g) => g.id === id) ?? []);
  return {
    key: crypto.randomUUID(), index, found, matches, ownedId: null,
    // With a lookalike in the wardrobe only the person can tell, so nothing is chosen for them.
    verdict: matches.length ? null : "new",
    category: found.category.value, layer: found.layer.value ?? "base", subcategory: found.subcategory.value ?? "", brand: found.brand.value ?? "", link: "",
    crop: found.crop ?? FULL, source: "photo", shopPictures: [], shopPicture: null, ownPicture: null, shop: null, search: null, asking: false, note: null, saving: "no",
  };
};

const wordsOf = ({ brand, subcategory, category, found }: Piece) =>
  searchWords({ brand: brand || null, lettering: found.lettering?.value ?? null, detail: found.detail.value, subcategory: subcategory || null, colorName: found.color.value?.name ?? null, category });
/** Only the garment itself is compared, never the whole photo. */
const cutOf = (photo: Picture, piece: Piece) => () => shrinkPhoto(photo.file, piece.crop);
/** Two at a time: quick enough, and the provider is not flooded. */
const SEARCHES_AT_ONCE = 2;
const searchable = (p: Piece) => p.verdict === "new" && p.saving !== "done" && !p.link.trim() && !p.search?.busy && !p.search?.result && wordsOf(p).length > 1;

/** The garments of one photo, one card each. With a rating behind the draft every answer is kept for the next photos. */
export function PieceReview({ store, draft, items, canSearch, onDone }: { canSearch: boolean; store: DraftStore; draft: Draft; items: WardrobeItem[]; onDone: () => void }) {
  const router = useRouter();
  const { photo, busy, ratingId } = draft;
  const pieces = draft.pieces ?? [];
  const [discarding, setDiscarding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  async function askShop(piece: Piece, link = piece.link, color: string | null = null) {
    // The link stays even when the shop keeps us out.
    store.patch(piece.key, { asking: true, note: null, link });
    try {
      const { pictures, ...shop } = await post<ShopFinding>("/api/shop", JSON.stringify({ url: link, color }), "Keine Verbindung. Der Shop wurde nicht gefragt.");
      const shopPictures = await openShopPictures(pictures, store.open);
      const shopPicture = shopPictures[0] ?? null;
      const twin = items.find((g) => sameProduct(g, { shopUrl: shopUrl(link), product: shop }));
      store.patch(piece.key, (p) => ({
        asking: false, link, shop, shopPictures, shopPicture, source: shopPicture ? "shop" : p.source === "shop" ? "photo" : p.source,
        brand: p.brand || (shop.brand ?? ""),
        note: twin ? { tone: "warn", text: `Dieses Produkt liegt schon in deinem Closet: „${garmentLabel(twin)}“.` } : shopPicture ? null : { tone: "ok", text: "Die Seite hat kein lesbares Bild. Es bleibt beim Bild aus deinem Foto." },
      }));
    } catch (e) {
      store.patch(piece.key, { asking: false, note: { tone: "error", text: (e as Error).message } });
    }
  }
  const changeSearch = (key: string) => (part: Partial<SearchState>) => store.patch(key, (p) => ({ search: { ...(p.search ?? newSearch(wordsOf(p))), ...part } }));
  /** Searches for all new garments. What is decided or stopped in the meantime is left out when its turn comes. */
  async function searchAll(waiting: Piece[]) {
    if (!photo) return;
    for (const p of waiting) changeSearch(p.key)({ open: false, busy: "queued", note: null });
    const queue = waiting.map((p) => p.key);
    const work = async () => {
      for (let key = queue.shift(); key && store.isCurrent(photo); key = queue.shift()) {
        const piece = store.piece(key);
        if (piece?.search?.busy !== "queued") continue;
        if (piece.verdict !== "new" || piece.link.trim()) changeSearch(key)({ busy: null });
        else await runSearch({ query: piece.search.query, itemId: null, photo: cutOf(photo, piece) }, changeSearch(key));
      }
    };
    await Promise.all(Array.from({ length: SEARCHES_AT_ONCE }, work));
  }
  async function ownPicture(piece: Piece, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await store.open(file).then((picture) => store.patch(piece.key, { ownPicture: picture, source: "own", note: null }), (e: Error) => store.patch(piece.key, { note: { tone: "error", text: e.message } }));
  }
  const fresh = pieces.filter((p) => p.verdict === "new");
  // A scan only has new garments to store. A check also keeps the other answers, and it may stay half done.
  const waiting = pieces.filter((p) => p.saving !== "done" && (ratingId ? p.verdict !== null : p.verdict === "new"));
  async function save() {
    if (!pieces || !photo) return;
    store.change({ busy: "save" });
    for (const piece of waiting) {
      store.patch(piece.key, { saving: "busy", error: undefined });
      try {
        let itemId = piece.verdict === "owned" ? piece.ownedId : null;
        if (piece.verdict === "new") {
          const body = new FormData();
          body.set("uploadKey", piece.key);
          body.set("category", piece.category!);
          // The cut happens here, so nothing but the garment is stored: no face, no room.
          const picture = { photo, shop: piece.shopPicture, own: piece.ownPicture }[piece.source] ?? photo;
          body.set("photo", await shrinkPhoto(picture.file, piece.source === "photo" ? piece.crop : undefined), "photo");
          body.set("found", JSON.stringify({
            analysis: piece.found, name: piece.shop?.name ?? "", layer: piece.category === "top" ? piece.layer : null, subcategory: piece.subcategory,
            material: piece.shop?.material ?? piece.found.material.value, brand: piece.brand, shopUrl: piece.link, product: piece.shop && toProduct(piece.shop), priceCents: null,
          }));
          ({ itemId } = await post<{ itemId: string }>("/api/items", body, "Keine Verbindung. Dieses Teil wurde nicht gespeichert."));
        }
        if (ratingId) {
          const kept = await decideAction({ ratingId, index: piece.index, decision: piece.verdict!, itemId }).catch(() => { throw new Error("Keine Verbindung. Diese Antwort wurde nicht gespeichert."); });
          if (!kept) throw new Error("Dieses Teil gibt es nicht mehr. Wähle ein anderes.");
        }
        store.patch(piece.key, { saving: "done" });
      } catch (e) {
        store.patch(piece.key, { saving: "failed", error: (e as Error).message });
      }
    }
    if (store.isCurrent(photo)) store.change({ busy: null });
    router.refresh();
  }
  const toSearch = canSearch ? pieces.filter(searchable) : [];
  const queued = pieces.filter((p) => p.search?.busy === "queued");
  const running = pieces.filter((p) => p.search?.busy === "search" || p.search?.busy === "compare");
  const missing = ratingId ? 0 : pieces.filter((p) => p.verdict === null).length;
  const unsaved = waiting.filter((p) => p.verdict === "new");
  const problem = missing ? `Entscheide noch bei ${missing === 1 ? "einem Teil" : `${missing} Teilen`}.`
    : unsaved.some((p) => !p.category) ? "Bei einem Teil fehlt die Kategorie."
    : ratingId && waiting.some((p) => p.verdict === "owned" && !p.ownedId) ? "Sag noch, welches Teil aus deinem Closet es ist."
    : unsaved.some((p) => p.link.trim() && !shopUrl(p.link)) ? "Ein Shop-Link ist nicht lesbar. Kopiere ihn aus der Adresszeile." : "";
  return (
    <div>
      <h3 ref={heading} tabIndex={-1} className="outline-none">{pieces.length === 1 ? "Ein Teil gefunden" : `${pieces.length} Teile gefunden`}</h3>
      <p role="status" className="text-small text-muted">{draft.comparing && "Ähnliche Teile werden noch verglichen. Du kannst schon entscheiden."}</p>
      {(toSearch.length > 1 || queued.length > 0) && (
        <section aria-label="Alle neuen Teile suchen" className="mt-4 space-y-2 border-y border-line py-4">
          {queued.length > 0 ? (
            <Button className="w-full" onClick={() => queued.forEach((p) => changeSearch(p.key)({ busy: null }))}>Suche anhalten</Button>
          ) : (
            <>
              <Button className="w-full" disabled={busy === "save"} onClick={() => void searchAll(toSearch)}>{toSearch.length} neue Teile online suchen</Button>
              <p className="text-small text-muted">Höchstens {toSearch.length * SEARCH_LIMITS.searches} Web-Suchen und {toSearch.length} Bildvergleiche bei deinem Anbieter. Welcher Treffer stimmt, entscheidest du.</p>
            </>
          )}
        </section>
      )}
      <p role="status" className="text-small text-muted">{running.length + queued.length > 0 && `Online-Suche: noch ${running.length + queued.length === 1 ? "ein Teil" : `${running.length + queued.length} Teile`}. Du kannst weitermachen.`}</p>
      <ul className="divide-y divide-line">
        {pieces.map((p) => <PieceCard key={p.key} items={ratingId ? items : null} piece={p} photo={photo!} canSearch={canSearch} locked={busy === "save"} change={(c) => store.patch(p.key, c)} onSearch={changeSearch(p.key)} onShop={(link, color) => void askShop(p, link, color)} onPicture={(e) => void ownPicture(p, e)} />)}
      </ul>
      <div className="space-y-3 pt-2" aria-live="polite">
        {waiting.length > 0 || missing > 0 || (ratingId && fresh.length === 0 && pieces.every((p) => p.saving === "no")) ? (
          <>
            {problem && <p className="text-small">{problem}</p>}
            <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={!!busy || !!problem || !waiting.length || pieces.some((p) => p.asking)} onClick={save}>{ratingId && !unsaved.length ? "Antworten speichern" : unsaved.length === 1 ? "1 Teil speichern" : `${unsaved.length} Teile speichern`}</Button>
            {ratingId ? null : discarding ? (
              <div role="alertdialog" aria-label="Ergebnis verwerfen" className="space-y-3">
                <p>Ergebnis verwerfen? Für ein neues braucht es wieder eine KI-Anfrage.</p>
                <div className="flex flex-wrap gap-3">
                  <Button autoFocus onClick={() => setDiscarding(false)}>Behalten</Button>
                  <Button look="danger" onClick={() => { setDiscarding(false); store.discard(); }}>Verwerfen</Button>
                </div>
              </div>
            ) : <Button look="plain" className="w-full" disabled={!!busy} onClick={() => setDiscarding(true)}>Ergebnis verwerfen</Button>}
          </>
        ) : (
          <>
            <Message tone="ok">{fresh.length === 0 ? (ratingId ? "Gemerkt." : "Nichts zu speichern.") : fresh.length === 1 ? "1 Teil liegt jetzt im Closet." : `${fresh.length} Teile liegen jetzt im Closet.`}</Message>
            <Button look="primary" size="tall" className="w-full" onClick={() => { if (!ratingId) store.discard(); onDone(); }}>Fertig</Button>
          </>
        )}
      </div>
    </div>
  );
}

function searchLabel(search: SearchState | null) {
  if (search?.open) return "Suche schließen";
  if (search?.busy) return { queued: "Suche wartet", search: "Wird gesucht …", compare: "Wird verglichen …" }[search.busy];
  const found = search?.result?.candidates.length;
  return found === undefined ? "Online suchen" : found === 0 ? "Nichts gefunden" : found === 1 ? "1 Treffer ansehen" : `${found} Treffer ansehen`;
}
function PieceCard({ piece, items, photo, canSearch, locked, change, onSearch, onShop, onPicture }: {
  piece: Piece; /** Wardrobe check: the person also says which own garment it is. */ items: WardrobeItem[] | null; photo: Picture; canSearch: boolean; locked: boolean; change: (change: Partial<Piece>) => void; onSearch: (part: Partial<SearchState>) => void; onShop: (link?: string, color?: string) => void; onPicture: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const { found, search } = piece;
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
          <span className="h-36 w-28 shrink-0 bg-tile p-1.5"><GarmentPicture piece={{ mediaId: null, src: picture.url, cutout: false, aspect: picture.aspect, crop: piece.source === "photo" ? piece.crop : null, colorHex: null, label }} eager /></span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium hyphens-auto break-words">{label}</p>
            {piece.saving === "done" ? <p className="flex items-center gap-2 text-ok"><Check aria-hidden className="size-5" />Gespeichert</p>
              : piece.saving === "busy" ? <p className="text-muted">Wird gespeichert …</p>
              : <Choice legend={`${label}: übernehmen?`} hideLegend options={items ? CHECK_VERDICTS : VERDICTS} value={piece.verdict} onChange={(verdict) => change({ verdict })} />}
            {piece.saving === "failed" && <Message tone="error">{piece.error}</Message>}
          </div>
        </div>
        {piece.saving !== "done" && (piece.matches.length > 0 || (items && piece.verdict === "owned")) && piece.verdict !== "skip" && piece.verdict !== "never" && (
          <div className="mt-3 space-y-3">
            <p className="text-small">{piece.hint ?? (piece.matches.length ? "Ist es eines davon aus deinem Closet?" : "Welches Teil aus deinem Closet ist es?")}</p>
            {piece.matches.length > 0 && (
              <ul className="flex gap-3">
                {piece.matches.map((g) => {
                  const content = (
                    <>
                      <span className="block h-20 bg-tile p-1"><GarmentPicture piece={itemPicture(g)} eager /></span>
                      <span className="line-clamp-2 hyphens-auto break-words">{garmentLabel(g)}</span>
                    </>
                  );
                  const chosen = piece.verdict === "owned" && piece.ownedId === g.id;
                  return (
                    <li key={g.id} className="w-24 text-small">
                      {items
                        ? <button type="button" aria-pressed={chosen} className={`w-full border-2 p-1 text-left ${chosen ? "border-ink" : "border-transparent hover:border-control"}`} onClick={() => change({ verdict: "owned", ownedId: g.id })}>{content}</button>
                        : content}
                    </li>
                  );
                })}
              </ul>
            )}
            {items && piece.verdict === "owned" && (
              <Field label={piece.matches.length ? "Oder ein anderes Teil" : "Teil"}>
                <Select value={piece.ownedId ?? ""} onChange={(e) => change({ ownedId: e.target.value })}>
                  <option value="" disabled>Aus dem Closet wählen</option>
                  {CATEGORIES.map((c) => {
                    const own = items.filter((g) => g.category === c.value);
                    return own.length > 0 && <optgroup key={c.value} label={c.label}>{own.map((g) => <option key={g.id} value={g.id}>{garmentLabel(g)}</option>)}</optgroup>;
                  })}
                </Select>
              </Field>
            )}
          </div>
        )}
        {piece.verdict === "new" && piece.saving !== "done" && (
          <div className="mt-4 space-y-4">
            {!found.category.value && category}
            {!typeKnown && type}
            {!brandKnown && brand}
            <div>
              <Field label="Link zum Shop"><Input inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2000} value={piece.link} placeholder="freiwillig" onChange={(e) => change({ link: e.target.value, note: null, shop: null, shopPictures: [], shopPicture: null, source: piece.source === "shop" ? "photo" : piece.source })} /></Field>
              {piece.link.trim() && <Button size="small" className="mt-2" busy={piece.asking} disabled={piece.asking || !shopUrl(piece.link)} onClick={() => onShop()}>Bild und Daten vom Shop holen</Button>}
              {canSearch && !piece.link.trim() && <Button size="small" className="mt-2" aria-expanded={!!search?.open} onClick={() => onSearch({ open: !search?.open, ...(search?.busy || search?.result ? {} : { query: search?.note ? search.query : wordsOf(piece) }) })}>{searchLabel(search)}</Button>}
              {canSearch && !piece.link.trim() && search && !search.open && search.note && <div className="mt-2"><Message tone={search.note.tone}>{search.note.text}</Message></div>}
              <div aria-live="polite" className="mt-2">
                {piece.note && <Message tone={piece.note.tone}>{piece.note.text}</Message>}
                {piece.shop && <ShopSummary shop={piece.shop} />}
              </div>
            </div>
            {search?.open && !piece.link.trim() && <SearchPanel state={search} change={onSearch} photo={cutOf(photo, piece)} onPick={(url) => { onSearch({ open: false }); onShop(url); }} />}
            {piece.shop && !piece.asking && <VariantChoice shop={piece.shop} onChoose={(color, url) => onShop(shopUrl(url) ?? piece.link, color)} />}
            {sources.length > 1 && <Choice legend="Welches Bild?" options={sources.map((s) => ({ value: s, label: SOURCE[s] }))} value={piece.source} onChange={(source) => change({ source })} />}
            {piece.source === "shop" && piece.shopPictures.length > 1 && <PictureChoice legend="Welches Shopbild?" pictures={piece.shopPictures.map((picture, i) => ({ picture, label: `Shopbild ${i + 1}` }))} value={piece.shopPicture} onChange={(shopPicture) => change({ shopPicture })} />}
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
