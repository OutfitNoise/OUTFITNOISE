"use client";
import { Check, ImageUp } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { decideAction } from "@/app/actions/rating";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, Field, Input, Message, Select } from "@/components/ui";
import { useT } from "@/i18n/client";
import { say, saidOf, Told } from "@/i18n/said";
import type { MessageKey, T } from "@/i18n/types";
import type { ScannedGarment } from "@/lib/ai/schemas";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES, categoryLabel } from "@/lib/domain/labels";
import { sameProduct } from "@/lib/domain/product";
import { foundFacts, itemFacts, recognize } from "@/lib/domain/recognize";
import { SEARCH_LIMITS, searchWords } from "@/lib/domain/product-search";
import { shopUrl } from "@/lib/domain/shop-url";
import type { ItemCategory } from "@/lib/domain/types";
import { wordFor } from "@/lib/domain/words";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ShopFinding } from "@/lib/shop/look-up";
import { FabricSwatch } from "./colors";
import { CropSliders, FULL } from "./crop-editor";
import { foundCertainty, foundValues, ItemFields, toEdit, type ItemValues } from "./item-fields";
import type { Draft, DraftStore, Picture, Piece, Source } from "./outfit-draft";
import { newSearch, runSearch, SearchPanel, type SearchState } from "./product-search";
import { openShopPictures, PictureChoice, ShopSummary, toProduct, VariantChoice } from "./shop-product";
import { shrinkPhoto } from "./upload";

const VERDICTS = ["new", "owned", "skip"] as const;
/** Fields of the form that a card asks for itself. */
const SHOWN = ["name", "category", "subcategory", "brand", "shopUrl"] as const;
const CHECK_VERDICTS = [...VERDICTS, "never"] as const;
const SOURCE = { photo: "products.yourPhoto", shop: "products.shopPicture", own: "products.ownPicture" } as const satisfies Record<Source, MessageKey>;
export const fileButton = "cursor-pointer has-focus-visible:focus-ring";
export const itemPicture = (g: WardrobeItem) => ({ mediaId: g.mediaId, cutout: g.hasCutout, aspect: g.aspect, crop: g.crop, colorHex: g.colorHex, label: "" });

export async function post<T>(url: string, body: BodyInit, offline: MessageKey): Promise<T> {
  const response = await fetch(url, { method: "POST", body }).catch(() => { throw new Told({ key: offline }); });
  const answer = (await response.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!response.ok || !answer) throw new Told(answer?.error ?? { key: "common.failedAgain" });
  return answer;
}

/** `candidates` are the own garments it could be; without them they are looked up by what is visible. */
export const toPiece = (found: ScannedGarment, items: WardrobeItem[], index: number, candidates?: string[]): Piece => {
  const ids = candidates ?? recognize([foundFacts(found)], items.map((g) => ({ id: g.id, facts: itemFacts(g) })), [])[0].candidateIds;
  const matches = ids.flatMap((id) => items.find((g) => g.id === id) ?? []);
  return {
    key: crypto.randomUUID(), index, found, matches, ownedId: null,
    // With a lookalike in the wardrobe only the person can tell, so nothing is chosen for them.
    verdict: matches.length ? null : "new",
    edits: {}, link: "",
    crop: found.crop ?? FULL, source: "photo", shopPictures: [], shopPicture: null, ownPicture: null, shop: null, search: null, asking: false, note: null, saving: "no",
  };
};

/** What the photo shows, then what the shop says, and above all what the person says. */
function valuesOf({ found, shop, link, edits }: Piece): ItemValues {
  const seen = foundValues(found);
  return { ...seen, name: shop?.name ?? "", material: shop?.material ?? seen.material, brand: seen.brand || (shop?.brand ?? ""), shopUrl: link, ...edits };
}
function wordsOf(t: T, piece: Piece) {
  const { brand, lettering, detail, subcategory, color, category } = valuesOf(piece);
  return searchWords(t, { brand: brand || null, lettering: lettering || null, detail: detail || null, subcategory: subcategory || null, colorName: color?.name ?? null, category: category || null });
}
/** Only the garment itself is compared, never the whole photo. */
const cutOf = (photo: Picture, piece: Piece) => () => shrinkPhoto(photo.file, piece.crop);
/** Two at a time: quick enough, and the provider is not flooded. */
const SEARCHES_AT_ONCE = 2;
const searchable = (t: T, p: Piece) => p.verdict === "new" && p.saving !== "done" && !p.link.trim() && !p.search?.busy && !p.search?.result && wordsOf(t, p).length > 1;

/** The garments of one photo, one card each. With a rating behind the draft every answer is kept for the next photos. */
export function PieceReview({ store, draft, items, canSearch, onDone }: { canSearch: boolean; store: DraftStore; draft: Draft; items: WardrobeItem[]; onDone: () => void }) {
  const t = useT();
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
      const { pictures, ...shop } = await post<ShopFinding>("/api/shop", JSON.stringify({ url: link, color }), "products.shopOffline");
      const shopPictures = await openShopPictures(pictures, store.open);
      const shopPicture = shopPictures[0] ?? null;
      const twin = items.find((g) => sameProduct(g, { shopUrl: shopUrl(link), product: shop }));
      store.patch(piece.key, (p) => ({
        asking: false, link, shop, shopPictures, shopPicture, source: shopPicture ? "shop" : p.source === "shop" ? "photo" : p.source,
        note: twin ? { tone: "warn", text: { key: "products.twin", values: { name: garmentLabel(t, twin) } } } : shopPicture ? null : { tone: "ok", text: { key: "products.review.noShopPicture" } },
      }));
    } catch (e) {
      store.patch(piece.key, { asking: false, note: { tone: "error", text: saidOf(e, { key: "common.failedAgain" }) } });
    }
  }
  const changeSearch = (key: string) => (part: Partial<SearchState>) => store.patch(key, (p) => ({ search: { ...(p.search ?? newSearch(wordsOf(t, p))), ...part } }));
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
    await store.open(file).then((picture) => store.patch(piece.key, { ownPicture: picture, source: "own", note: null }), (e: unknown) => store.patch(piece.key, { note: { tone: "error", text: saidOf(e, { key: "wardrobe.photo.unreadable" }) } }));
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
          const values = valuesOf(piece);
          body.set("category", values.category);
          // The cut happens here, so nothing but the garment is stored: no face, no room.
          const picture = { photo, shop: piece.shopPicture, own: piece.ownPicture }[piece.source] ?? photo;
          body.set("photo", await shrinkPhoto(picture.file, piece.source === "photo" ? piece.crop : undefined), "photo");
          body.set("found", JSON.stringify({ ...toEdit(values), analysis: piece.found, product: piece.shop && toProduct(piece.shop) }));
          ({ itemId } = await post<{ itemId: string }>("/api/items", body, "products.review.itemOffline"));
        }
        if (ratingId) {
          const kept = await decideAction({ ratingId, index: piece.index, decision: piece.verdict!, itemId }).catch(() => { throw new Told({ key: "products.review.answerOffline" }); });
          if (!kept) throw new Told({ key: "products.review.gone" });
        }
        store.patch(piece.key, { saving: "done" });
      } catch (e) {
        store.patch(piece.key, { saving: "failed", error: saidOf(e, { key: "common.failedAgain" }) });
      }
    }
    if (store.isCurrent(photo)) store.change({ busy: null });
    router.refresh();
  }
  const toSearch = canSearch ? pieces.filter((p) => searchable(t, p)) : [];
  const queued = pieces.filter((p) => p.search?.busy === "queued");
  const running = pieces.filter((p) => p.search?.busy === "search" || p.search?.busy === "compare");
  const missing = ratingId ? 0 : pieces.filter((p) => p.verdict === null).length;
  const unsaved = waiting.filter((p) => p.verdict === "new");
  const problem = missing ? t("products.review.undecided", { count: missing })
    : unsaved.some((p) => !valuesOf(p).category) ? t("products.review.noCategory")
    : ratingId && waiting.some((p) => p.verdict === "owned" && !p.ownedId) ? t("products.review.whichOwn")
    : unsaved.some((p) => p.link.trim() && !shopUrl(p.link)) ? t("products.review.badLink") : "";
  return (
    <div>
      <h3 ref={heading} tabIndex={-1} className="outline-none">{t("products.review.found", { count: pieces.length })}</h3>
      <p role="status" className="text-small text-muted">{draft.comparing && t("products.review.comparing")}</p>
      {(toSearch.length > 1 || queued.length > 0) && (
        <section aria-label={t("products.review.searchAllLabel")} className="mt-4 space-y-2 border-y border-line py-4">
          {queued.length > 0 ? (
            <Button className="w-full" onClick={() => queued.forEach((p) => changeSearch(p.key)({ busy: null }))}>{t("products.review.stop")}</Button>
          ) : (
            <>
              <Button className="w-full" disabled={busy === "save"} onClick={() => void searchAll(toSearch)}>{t("products.review.searchAll", { count: toSearch.length })}</Button>
              <p className="text-small text-muted">{t("products.review.searchAllCost", { searches: toSearch.length * SEARCH_LIMITS.searches, count: toSearch.length })}</p>
            </>
          )}
        </section>
      )}
      <p role="status" className="text-small text-muted">{running.length + queued.length > 0 && t("products.review.running", { count: running.length + queued.length })}</p>
      <ul className="divide-y divide-line">
        {pieces.map((p) => <PieceCard key={p.key} items={ratingId ? items : null} piece={p} photo={photo!} canSearch={canSearch} locked={busy === "save"} change={(c) => store.patch(p.key, c)} onSearch={changeSearch(p.key)} onShop={(link, color) => void askShop(p, link, color)} onPicture={(e) => void ownPicture(p, e)} />)}
      </ul>
      <div className="space-y-3 pt-2" aria-live="polite">
        {waiting.length > 0 || missing > 0 || (ratingId && fresh.length === 0 && pieces.every((p) => p.saving === "no")) ? (
          <>
            {problem && <p className="text-small">{problem}</p>}
            <Button look="primary" size="tall" className="w-full" busy={busy === "save"} disabled={!!busy || !!problem || !waiting.length || pieces.some((p) => p.asking)} onClick={save}>{ratingId && !unsaved.length ? t("products.review.saveAnswers") : t("products.review.save", { count: unsaved.length })}</Button>
            {ratingId ? null : discarding ? (
              <div role="alertdialog" aria-label={t("products.review.discard")} className="space-y-3">
                <p>{t("products.review.discardText")}</p>
                <div className="flex flex-wrap gap-3">
                  <Button autoFocus onClick={() => setDiscarding(false)}>{t("common.keep")}</Button>
                  <Button look="danger" onClick={() => { setDiscarding(false); store.discard(); }}>{t("products.review.discardYes")}</Button>
                </div>
              </div>
            ) : <Button look="plain" className="w-full" disabled={!!busy} onClick={() => setDiscarding(true)}>{t("products.review.discard")}</Button>}
          </>
        ) : (
          <>
            <Message tone="ok">{fresh.length === 0 ? t(ratingId ? "products.review.noted" : "products.review.nothing") : t("products.review.stored", { count: fresh.length })}</Message>
            <Button look="primary" size="tall" className="w-full" onClick={() => { if (!ratingId) store.discard(); onDone(); }}>{t("common.done")}</Button>
          </>
        )}
      </div>
    </div>
  );
}

function searchLabel(t: T, search: SearchState | null) {
  if (search?.open) return t("products.review.closeSearch");
  if (search?.busy) return t(({ queued: "products.review.searchQueued", search: "products.review.searching", compare: "products.review.comparingOne" } as const)[search.busy]);
  const found = search?.result?.candidates.length;
  return found === undefined ? t("products.search.start") : t("products.review.viewResults", { count: found });
}
function PieceCard({ piece, items, photo, canSearch, locked, change, onSearch, onShop, onPicture }: {
  piece: Piece; /** Wardrobe check: the person also says which own garment it is. */ items: WardrobeItem[] | null; photo: Picture; canSearch: boolean; locked: boolean; change: (change: Partial<Piece>) => void; onSearch: (part: Partial<SearchState>) => void; onShop: (link?: string, color?: string) => void; onPicture: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const t = useT();
  const { found, search } = piece;
  const values = valuesOf(piece);
  const set = (edits: Partial<ItemValues>) => change({ edits: { ...piece.edits, ...edits } });
  const kind = values.subcategory.trim();
  // The name of a shop is long and says little here, so only a name the person typed replaces type and colour.
  const title = garmentLabel(t, { name: piece.edits.name ?? "", subcategory: kind || null, colorName: values.color?.name ?? null, category: values.category || "accessory", layer: null });
  const label = values.category || kind || piece.edits.name?.trim() ? title : t("products.review.unknown");
  const summary = [values.color, ...values.secondaryColors].flatMap((c) => (c ? [wordFor(t, "colors", c.name)] : [])).join(", ");
  const picture = { photo, shop: piece.shopPicture, own: piece.ownPicture }[piece.source] ?? photo;
  const sources = (["photo", "shop", "own"] as const).filter((s) => s === "photo" || (s === "shop" ? piece.shopPicture : piece.ownPicture));
  // What the person changed no longer comes from the photo.
  const certainty = { ...foundCertainty(found), ...Object.fromEntries(Object.keys(piece.edits).map((field) => [field, "confirmed" as const])) };
  const [typeKnown, brandKnown] = [found.subcategory.value !== null, found.brand.value !== null];
  const category = (
    <Field label={t("wardrobe.form.category")}>
      <Select value={values.category} onChange={(e) => set({ category: e.target.value as ItemCategory })}>
        <option value="" disabled>{t("wardrobe.photo.what")}</option>
        {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(t, c)}</option>)}
      </Select>
    </Field>
  );
  const type = <Field label={t("wardrobe.form.type")}><Input maxLength={60} value={values.subcategory} placeholder={t("wardrobe.form.typeExample")} onChange={(e) => set({ subcategory: e.target.value })} /></Field>;
  const brand = <Field label={t("wardrobe.form.brand")} hint={brandKnown ? t("products.review.readOnPhoto") : undefined}><Input maxLength={60} value={values.brand} placeholder={t("products.optional")} onChange={(e) => set({ brand: e.target.value })} /></Field>;
  return (
    <li className="py-5">
      <fieldset disabled={locked} className="min-w-0">
        <legend className="sr-only">{label}</legend>
        <div className="flex gap-4">
          <span className="h-36 w-28 shrink-0 rounded-image bg-tile shadow-image p-1.5"><GarmentPicture piece={{ mediaId: null, src: picture.url, cutout: false, aspect: picture.aspect, crop: piece.source === "photo" ? piece.crop : null, colorHex: null, label }} eager /></span>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-medium hyphens-auto break-words">{label}</p>
            {piece.saving === "done" ? <p className="flex items-center gap-2 text-ok"><Check aria-hidden className="size-5" />{t("products.review.saved")}</p>
              : piece.saving === "busy" ? <p className="text-muted">{t("products.review.saving")}</p>
              : <Choice legend={t("products.review.takeOver", { name: label })} hideLegend options={(items ? CHECK_VERDICTS : VERDICTS).map((value) => ({ value, label: t(`products.review.verdicts.${value}`) }))} value={piece.verdict} onChange={(verdict) => change({ verdict })} />}
            {piece.saving === "failed" && <Message tone="error">{say(t, piece.error ?? "")}</Message>}
          </div>
        </div>
        {piece.saving !== "done" && (piece.matches.length > 0 || (items && piece.verdict === "owned")) && piece.verdict !== "skip" && piece.verdict !== "never" && (
          <div className="mt-3 space-y-3">
            <p className="text-small">{piece.hint?.match ? t("products.review.seenAs", { name: garmentLabel(t, piece.hint.match) })
              : t(piece.hint ? "products.review.seenNone" : piece.matches.length ? "products.review.oneOfThese" : "products.review.whichOne")}</p>
            {piece.matches.length > 0 && (
              <ul className="flex gap-3">
                {piece.matches.map((g) => {
                  const content = (
                    <>
                      <span className="block h-20 rounded-image bg-tile shadow-image p-1"><GarmentPicture piece={itemPicture(g)} eager /></span>
                      <span className="line-clamp-2 hyphens-auto break-words">{garmentLabel(t, g)}</span>
                    </>
                  );
                  const chosen = piece.verdict === "owned" && piece.ownedId === g.id;
                  return (
                    <li key={g.id} className="w-24 text-small">
                      {items
                        ? <button type="button" aria-pressed={chosen} className={`w-full rounded-card border-2 p-1 text-left ${chosen ? "border-ink" : "border-transparent hover:border-control"}`} onClick={() => change({ verdict: "owned", ownedId: g.id })}>{content}</button>
                        : content}
                    </li>
                  );
                })}
              </ul>
            )}
            {items && piece.verdict === "owned" && (
              <Field label={t(piece.matches.length ? "products.review.otherOne" : "products.review.piece")}>
                <Select value={piece.ownedId ?? ""} onChange={(e) => change({ ownedId: e.target.value })}>
                  <option value="" disabled>{t("products.review.choose")}</option>
                  {CATEGORIES.map((c) => {
                    const own = items.filter((g) => g.category === c);
                    return own.length > 0 && <optgroup key={c} label={categoryLabel(t, c)}>{own.map((g) => <option key={g.id} value={g.id}>{garmentLabel(t, g)}</option>)}</optgroup>;
                  })}
                </Select>
              </Field>
            )}
          </div>
        )}
        {piece.verdict === "new" && piece.saving !== "done" && (
          <div className="mt-4 space-y-4">
            <p className="flex items-center gap-3 text-small text-muted">
              <FabricSwatch color={values.color?.hex ?? null} secondaryColors={values.secondaryColors} printColors={values.printColors} pattern={values.pattern || null} className="size-11" />
              <span>{[summary, values.pattern && wordFor(t, "patterns", values.pattern), values.printColors.length > 0 && t("products.review.printIn", { colors: values.printColors.map((c) => wordFor(t, "colors", c.name)).join(", ") }), values.material && wordFor(t, "materials", values.material)].filter(Boolean).join(" · ") || t("products.review.noFacts")}</span>
            </p>
            <Field label={t("wardrobe.form.name")} hint={t("wardrobe.form.nameHint")}><Input maxLength={80} value={values.name} placeholder={t("products.optional")} onChange={(e) => set({ name: e.target.value })} /></Field>
            {!found.category.value && category}
            {!typeKnown && type}
            {!brandKnown && brand}
            <div>
              <Field label={t("wardrobe.form.shopUrl")}><Input inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2000} value={piece.link} placeholder={t("products.optional")} onChange={(e) => change({ link: e.target.value, note: null, shop: null, shopPictures: [], shopPicture: null, source: piece.source === "shop" ? "photo" : piece.source })} /></Field>
              {piece.link.trim() && <Button size="small" className="mt-2" busy={piece.asking} disabled={piece.asking || !shopUrl(piece.link)} onClick={() => onShop()}>{t("products.review.fromShop")}</Button>}
              {canSearch && !piece.link.trim() && <Button size="small" className="mt-2" aria-expanded={!!search?.open} onClick={() => onSearch({ open: !search?.open, ...(search?.busy || search?.result ? {} : { query: search?.note ? search.query : wordsOf(t, piece) }) })}>{searchLabel(t, search)}</Button>}
              {canSearch && !piece.link.trim() && search && !search.open && search.note && <div className="mt-2"><Message tone={search.note.tone}>{say(t, search.note.text)}</Message></div>}
              <div aria-live="polite" className="mt-2">
                {piece.note && <Message tone={piece.note.tone}>{say(t, piece.note.text)}</Message>}
                {piece.shop && <ShopSummary shop={piece.shop} />}
              </div>
            </div>
            {search?.open && !piece.link.trim() && <SearchPanel state={search} change={onSearch} photo={cutOf(photo, piece)} onPick={(url) => { onSearch({ open: false }); onShop(url); }} />}
            {piece.shop && !piece.asking && <VariantChoice shop={piece.shop} onChoose={(color, url) => onShop(shopUrl(url) ?? piece.link, color)} />}
            {sources.length > 1 && <Choice legend={t("products.whichPicture")} options={sources.map((s) => ({ value: s, label: t(SOURCE[s]) }))} value={piece.source} onChange={(source) => change({ source })} />}
            {piece.source === "shop" && piece.shopPictures.length > 1 && <PictureChoice legend={t("products.review.whichShopPicture")} pictures={piece.shopPictures.map((picture, i) => ({ picture, label: t("products.shopPictureNo", { number: i + 1 }) }))} value={piece.shopPicture} onChange={(shopPicture) => change({ shopPicture })} />}
            <details>
              <summary className="min-h-11 py-2.5 text-small">{t("products.review.change")}</summary>
              <div className="space-y-4 pb-2">
                <p className="text-small text-muted">{t("products.review.changeText")}</p>
                {found.category.value && category}
                {typeKnown && type}
                {brandKnown && brand}
                <ItemFields values={values} set={set} certainty={certainty} omit={SHOWN} />
                {piece.source === "photo" && <CropSliders crop={piece.crop} onChange={(crop) => change({ crop })} />}
                <label className={buttonStyle({ look: "quiet", className: `relative ${fileButton}` })}>
                  <ImageUp aria-hidden className="size-5" />{t("products.review.otherPicture")}
                  <input type="file" accept="image/*" onChange={onPicture} className="sr-only" aria-label={t("products.review.otherPictureFor", { name: label })} />
                </label>
              </div>
            </details>
          </div>
        )}
      </fieldset>
    </li>
  );
}
