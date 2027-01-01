"use client";
import { Plus, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { openAddSheet } from "@/components/add-sheet";
import { GarmentCard } from "@/components/garment-card";
import { recreation } from "@/components/outfits/recreation";
import { photoForRating } from "@/components/shared-content";
import { Button, Choice, cn, Input, Sheet } from "@/components/ui";
import { setAddress, useQuery } from "@/components/use-query";
import { useFormat, useT } from "@/i18n/client";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES, categoryLabel } from "@/lib/domain/labels";
import { SEASONS } from "@/lib/domain/types";
import { capitalized, wordFor } from "@/lib/domain/words";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { ItemDetail } from "./item-detail";
import { LinkImport } from "./link-import";
import { isPending, openPieces, scanDraft } from "./outfit-draft";
import { ProductSearch } from "./product-search";
import { OutfitScan, reviewPhoto } from "./outfit-scan";
import { SharedContent } from "./shared-sheet";

const wideQuery = "(min-width: 64rem)";
const useWide = () => useSyncExternalStore(
  (done) => { const m = window.matchMedia(wideQuery); m.addEventListener("change", done); return () => m.removeEventListener("change", done); },
  () => window.matchMedia(wideQuery).matches, () => false,
);
const PLACES = ["available", "laundry", "lent"] as const;
const FORMALITY = [1, 2, 3, 4, 5] as const;
/** What a tile says about a garment that is being read, in the words of `wardrobe.status`. */
const BUSY = new Set<WardrobeItem["analysisStatus"]>(["queued", "running", "failed"]);

const Tile = memo(function Tile({ item, selected, onOpen }: { item: WardrobeItem; selected: boolean; onOpen: (id: string) => void }) {
  const t = useT();
  const { day } = useFormat();
  const worn = item.lastWornOn ? t("wardrobe.wornLast", { count: item.wearCount, date: day(item.lastWornOn) }) : t("wardrobe.worn", { count: item.wearCount });
  const state = BUSY.has(item.analysisStatus) ? t(`wardrobe.status.${item.analysisStatus as "queued" | "running" | "failed"}`)
    : item.availability !== "available" ? `${t(`wardrobe.places.${item.availability}`)} · ${worn}` : worn;
  return (
    <li className="[contain-intrinsic-size:auto_19rem] [content-visibility:auto]">
      <button type="button" data-item={item.id} aria-current={selected || undefined} onClick={() => onOpen(item.id)} className="block w-full text-left transition-opacity active:opacity-60">
        <GarmentCard selected={selected} faded={item.availability !== "available"} brand={item.brand} name={garmentLabel(t, item)} note={state}
          piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label: "" }} />
      </button>
    </li>
  );
});

export function WardrobeScreen({ owner, items, reserved, receiver, canSearch, canEdit }: { canSearch: boolean; canEdit: boolean; owner: string; items: WardrobeItem[]; /** The event a piece is needed for, in words. */ reserved: Record<string, string>; /** Host of the AI provider that looks at photos. */ receiver: string | null }) {
  const t = useT();
  const router = useRouter();
  const params = useQuery();
  const wide = useWide();
  const pushed = useRef(false);
  const [filters, setFilters] = useState(false);
  const [chosen, setChosen] = useState<string>();
  const [sharedUrl, setSharedUrl] = useState<string>();
  const endLink = (next: Record<string, string> = {}) => { setChosen(undefined); setSharedUrl(undefined); filter({ neu: "", ...next }); };
  const get = (name: string) => params.get(name) ?? "";
  const [query, setQuery] = useState(get("q"));
  const search = useDeferredValue(query);
  const openId = get("teil");
  const open = items.find((g) => g.id === openId);
  const adding = get("neu");
  const outfit = scanDraft.useDraft(owner);
  const waiting = openPieces(outfit);

  const href = useCallback((change: Record<string, string>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
    return `${window.location.pathname}${next.size ? `?${next}` : ""}`;
  }, []);
  const filter = (change: Record<string, string>) => setAddress("replace", href(change));
  const recreate = (look: Blob | string) => {
    void (typeof look === "string" ? recreation.fromLink(owner, look) : recreation.choose(owner, look));
    router.replace("/outfits/nachbauen");
  };
  const openItem = useCallback((id: string) => {
    if (new URLSearchParams(window.location.search).has("teil")) setAddress("replace", href({ teil: id }));
    else { pushed.current = true; setAddress("push", href({ teil: id })); }
  }, [href]);
  const close = () => {
    if (pushed.current) window.history.back();
    else setAddress("replace", href({ teil: "", neu: "" }));
    pushed.current = false;
  };
  // Whichever way the detail closes, focus goes back to the garment it came from.
  const last = useRef("");
  useEffect(() => {
    if (last.current && !openId) {
      pushed.current = false;
      document.querySelector<HTMLElement>(`[data-item="${last.current}"]`)?.focus({ preventScroll: true });
    }
    last.current = openId;
  }, [openId]);

  const analysing = items.some((g) => g.analysisStatus === "queued" || g.analysisStatus === "running");
  useEffect(() => {
    if (!analysing) return;
    const timer = setInterval(() => router.refresh(), 4_000);
    return () => clearInterval(timer);
  }, [analysing, router]);

  const [category, color, season, formality, place, sort] = ["art", "farbe", "saison", "form", "wo", "sortiert"].map(get);
  // Both the words on the screen and the stored ids are searched, so "navy" finds a garment in German too.
  const texts = useMemo(() => new Map(items.map((g) => [g.id, [
    garmentLabel(t, g), g.subcategory, g.colorName, g.colorName && wordFor(t, "colors", g.colorName), g.material, g.material && wordFor(t, "materials", g.material), g.pattern, g.pattern && wordFor(t, "patterns", g.pattern),
    g.detail, g.lettering, g.brand, g.product?.name, g.product?.sku, ...g.styleTags,
  ].join(" ").toLocaleLowerCase(t.locale)])), [items, t]);
  const shown = useMemo(() => {
    const words = search.toLocaleLowerCase(t.locale).split(/\s+/).filter(Boolean);
    const hits = items.filter((g) => {
      if (category && g.category !== category) return false;
      if (color && g.colorName !== color) return false;
      if (season && !g.seasons.includes(season)) return false;
      if (formality && String(g.formality) !== formality) return false;
      if (place && g.availability !== place) return false;
      return words.every((w) => texts.get(g.id)!.includes(w));
    });
    if (sort === "oft") return hits.sort((a, b) => b.wearCount - a.wearCount);
    if (sort === "zuletzt") return hits.sort((a, b) => (b.lastWornOn ?? "").localeCompare(a.lastWornOn ?? ""));
    return hits;
  }, [items, texts, t, search, category, color, season, formality, place, sort]);
  const any = { value: "", label: t("wardrobe.list.all") };
  const colors = useMemo(() => [...new Set(items.flatMap((g) => g.colorName ?? []))].map((value) => ({ value, label: wordFor(t, "colors", value) })).sort((a, b) => a.label.localeCompare(b.label, t.locale)), [items, t]);
  const seasons = SEASONS.map((value) => ({ value: value as string, label: capitalized(wordFor(t, "seasons", value)) }));
  const formalities = FORMALITY.map((n) => ({ value: String(n), label: capitalized(t(`wardrobe.formality.${n}`)) }));
  const places = PLACES.map((value) => ({ value: value as string, label: t(`wardrobe.places.${value}`) }));
  const sorts = [{ value: "", label: t("wardrobe.list.newest") }, { value: "oft", label: t("wardrobe.list.mostWorn") }, { value: "zuletzt", label: t("wardrobe.list.lastWorn") }];
  const active = ([["farbe", colors, color], ["saison", seasons, season], ["form", formalities, formality], ["wo", places, place]] as const)
    .flatMap(([name, options, value]) => options.filter((o) => o.value === value).map((o) => [name, o.label] as const));
  const extra = active.length;
  // The search sign in the top bar leads here.
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (window.location.hash === "#suche") field.current?.focus(); }, []);
  const reset = () => { setQuery(""); filter({ q: "", art: "", farbe: "", saison: "", form: "", wo: "", sortiert: "" }); };

  return (
    <div className={cn(open && "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem]")}>
      <div inert={!!open && !wide} className="page max-w-[100rem]">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div><h1 className="ornament">{t("navigation.closet")}</h1><p className="meta mt-1 text-muted">{t("wardrobe.pieces", { count: items.length })}</p></div>
          <Button className="hyphens-auto wrap-anywhere" onClick={openAddSheet}><Plus aria-hidden className="size-5" />{t("wardrobe.add")}</Button>
        </div>
        {receiver && isPending(outfit) && (
          <Button className="mt-2 w-full" busy={outfit.busy !== null} onClick={() => filter({ neu: "outfit" })}>
            {outfit.busy === "scan" ? t("wardrobe.list.scanning") : t("wardrobe.list.scanOpen", { count: waiting })}
          </Button>
        )}
        <div className="mt-5 flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">{t("navigation.searchCloset")}</span>
            <Search aria-hidden className="pointer-events-none absolute left-3 top-3.5 size-5 text-muted" />
            <Input ref={field} id="suche" type="search" value={query} placeholder={t("wardrobe.list.placeholder")} className="pl-10" onChange={(e) => { setQuery(e.target.value); filter({ q: e.target.value }); }} />
          </label>
          <Button onClick={() => setFilters(true)} aria-label={extra ? t("wardrobe.list.filterActive", { count: extra }) : t("wardrobe.list.filter")} className="px-3"><SlidersHorizontal aria-hidden className="size-5" />{extra || null}</Button>
        </div>
        <div role="group" aria-label={t("wardrobe.list.category")} className="no-bar -mx-4 mt-4 flex overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0">
          {[any, ...CATEGORIES.map((value) => ({ value, label: categoryLabel(t, value) }))].map((c) => (
            <button key={c.value} type="button" aria-pressed={category === c.value} onClick={() => filter({ art: c.value })} className={cn("min-h-11 shrink-0 border-b-2 px-3 type-navigation text-action transition-colors hover:text-ink", category === c.value ? "border-primary text-ink" : "border-transparent text-muted")}>{c.label}</button>
          ))}
        </div>
        {extra > 0 && (
          <div role="group" aria-label={t("wardrobe.list.activeFilters")} className="mt-3 flex flex-wrap gap-2">
            {active.map(([name, label]) => <button key={name} type="button" onClick={() => filter({ [name]: "" })} aria-label={t("wardrobe.list.removeFilter", { name: label })} className="inline-flex min-h-11 items-center gap-2 rounded-badge bg-active px-3 text-small hover:bg-hover">{label}<X aria-hidden className="size-4" /></button>)}
          </div>
        )}
        <p role="status" className="sr-only">{t("wardrobe.pieces", { count: shown.length })}</p>
        {shown.length === 0 ? (
          <div className="mt-10"><p>{t(items.length === 0 ? "wardrobe.list.empty" : "wardrobe.list.noMatch")}</p>{items.length > 0 && <Button className="mt-4" onClick={reset}>{t("wardrobe.list.showAll")}</Button>}</div>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] lg:gap-x-5">
            {shown.map((g) => <Tile key={g.id} item={g} selected={g.id === openId} onOpen={openItem} />)}
          </ul>
        )}
        <Link href="/schrank/statistik" className="mt-8 inline-flex min-h-11 items-center link">{t("metadata.statistics")}</Link>
      </div>

      <aside aria-labelledby={open ? "teil-titel" : undefined} onKeyDown={(e) => { if (e.key === "Escape" && open) close(); }}
        className={cn("bg-background lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-l lg:border-line", open ? "fixed inset-0 z-40 overflow-y-auto overscroll-contain lg:z-auto" : "hidden")} data-cover={open ? "" : undefined}>
        {open && <ItemDetail key={open.id} item={open} items={items} reserved={reserved[open.id]} canSearch={canSearch} canEdit={canEdit} hasAi={!!receiver} onClose={close} />}
      </aside>

      <Sheet open={filters} onOpenChange={setFilters} title={t("wardrobe.list.filter")} footer={<div className="flex flex-wrap gap-3"><Button size="tall" onClick={reset}>{t("wardrobe.list.reset")}</Button><Button look="primary" size="tall" className="grow" onClick={() => setFilters(false)}>{t("wardrobe.list.show", { count: shown.length })}</Button></div>}>
        <div className="space-y-6">
          <Choice legend={t("wardrobe.list.sort")} options={sorts} value={sort} onChange={(v) => filter({ sortiert: v })} />
          <Choice legend={t("wardrobe.list.color")} options={[any, ...colors]} value={color} onChange={(v) => filter({ farbe: v })} />
          <Choice legend={t("wardrobe.list.season")} options={[any, ...seasons]} value={season} onChange={(v) => filter({ saison: v })} />
          <Choice legend={t("wardrobe.list.formality")} options={[any, ...formalities]} value={formality} onChange={(v) => filter({ form: v })} />
          <Choice legend={t("wardrobe.list.place")} options={[any, ...places]} value={place} onChange={(v) => filter({ wo: v })} />
        </div>
      </Sheet>
      <Sheet open={adding === "link"} onOpenChange={(o) => !o && endLink()} title={t("wardrobe.list.link")} description={t("wardrobe.list.linkText")}>
        <LinkImport items={items} start={chosen} link={sharedUrl} onDone={() => endLink()} onOpen={(id) => endLink({ teil: id })} onRecreate={receiver ? recreate : undefined} />
      </Sheet>
      <Sheet open={adding === "geteilt"} onOpenChange={(o) => !o && filter({ neu: "" })} title={t("wardrobe.shared.title")} description={t("wardrobe.shared.text")}>
        <SharedContent canRead={!!receiver} scanOpen={isPending(outfit)} onDone={() => filter({ neu: "" })}
          onLink={(link) => { setSharedUrl(link); filter({ neu: "link" }); }}
          onScan={(photo) => { void reviewPhoto(owner, photo); filter({ neu: "outfit" }); }}
          onRecreate={recreate}
          onRate={(photo) => { photoForRating.hand(photo); router.replace("/outfits/kritik"); }} />
      </Sheet>
      {canSearch && (
        <Sheet open={adding === "suche"} onOpenChange={(o) => !o && filter({ neu: "" })} title={t("wardrobe.list.search")} description={t("wardrobe.list.searchText")}>
          <ProductSearch words="" onPick={(url) => { setChosen(url); filter({ neu: "link" }); }} />
        </Sheet>
      )}
      {receiver && (
        <Sheet open={adding === "outfit"} onOpenChange={(o) => { if (o) return; if (outfit.pieces && !isPending(outfit)) scanDraft.discard(); filter({ neu: "" }); }} title={t("wardrobe.list.scan")} description={t("wardrobe.list.scanText")}>
          <OutfitScan canSearch={canSearch} owner={owner} receiver={receiver} items={items} onDone={() => filter({ neu: "" })} />
        </Sheet>
      )}
    </div>
  );
}
