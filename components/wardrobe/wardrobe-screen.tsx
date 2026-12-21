"use client";
import { Plus, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { openAddSheet } from "@/components/add-sheet";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Choice, cn, Input, Sheet } from "@/components/ui";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES } from "@/lib/domain/labels";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { ItemDetail } from "./item-detail";
import { LinkImport } from "./link-import";
import { isPending, openPieces, scanDraft } from "./outfit-draft";
import { ProductSearch } from "./product-search";
import { OutfitScan } from "./outfit-scan";

const wideQuery = "(min-width: 64rem)";
const useWide = () => useSyncExternalStore(
  (done) => { const m = window.matchMedia(wideQuery); m.addEventListener("change", done); return () => m.removeEventListener("change", done); },
  () => window.matchMedia(wideQuery).matches, () => false,
);
const STATUS: Partial<Record<WardrobeItem["analysisStatus"], string>> = { queued: "Wartet", running: "In Analyse", failed: "Analyse fehlgeschlagen" };
const AWAY = { available: null, laundry: "In der Wäsche", lent: "Verliehen" } as const;
const SORTS = [{ value: "", label: "Neueste" }, { value: "oft", label: "Am meisten getragen" }, { value: "zuletzt", label: "Zuletzt getragen" }];
const ANY = { value: "", label: "Alle" };
const SEASONS = [ANY, { value: "frühling", label: "Frühling" }, { value: "sommer", label: "Sommer" }, { value: "herbst", label: "Herbst" }, { value: "winter", label: "Winter" }];
const FORMALITY = [ANY, { value: "1", label: "Sportlich" }, { value: "2", label: "Leger" }, { value: "3", label: "Gepflegt" }, { value: "4", label: "Förmlich" }, { value: "5", label: "Festlich" }];
const PLACES = [ANY, { value: "available", label: "Verfügbar" }, { value: "laundry", label: "In der Wäsche" }, { value: "lent", label: "Verliehen" }];

const Tile = memo(function Tile({ item, selected, onOpen }: { item: WardrobeItem; selected: boolean; onOpen: (id: string) => void }) {
  const state = STATUS[item.analysisStatus] ?? AWAY[item.availability] ?? (item.wearCount ? `${item.wearCount}× getragen` : "Noch nie getragen");
  return (
    <li className="[contain-intrinsic-size:auto_19rem] [content-visibility:auto]">
      <button type="button" data-item={item.id} aria-current={selected || undefined} onClick={() => onOpen(item.id)} className="block w-full text-left transition-opacity active:opacity-60">
        <span className={cn("block aspect-4/5 bg-tile p-2", selected && "ring-3 ring-inset ring-primary", item.availability !== "available" && "opacity-60")}>
          <GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label: "" }} />
        </span>
        {item.brand && <span className="meta mt-2 block truncate text-muted">{item.brand}</span>}
        <span className={cn("line-clamp-2 block hyphens-auto break-words font-condensed text-action font-semibold", item.brand ? "mt-0.5" : "mt-2")}>{garmentLabel(item)}</span>
        <span className="mt-0.5 block text-small text-muted">{state}</span>
      </button>
    </li>
  );
});

export function WardrobeScreen({ owner, items, receiver, canSearch, canEdit }: { canSearch: boolean; canEdit: boolean; owner: string; items: WardrobeItem[]; /** Host of the AI provider that looks at photos. */ receiver: string | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const wide = useWide();
  const pushed = useRef(false);
  const [filters, setFilters] = useState(false);
  const [chosen, setChosen] = useState<string>();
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
  const filter = (change: Record<string, string>) => window.history.replaceState(null, "", href(change));
  const openItem = useCallback((id: string) => {
    if (new URLSearchParams(window.location.search).has("teil")) window.history.replaceState(null, "", href({ teil: id }));
    else { pushed.current = true; window.history.pushState(null, "", href({ teil: id })); }
  }, [href]);
  const close = () => {
    if (pushed.current) window.history.back();
    else window.history.replaceState(null, "", href({ teil: "", neu: "" }));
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
  const shown = useMemo(() => {
    const words = search.toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
    const hits = items.filter((g) => {
      if (category && g.category !== category) return false;
      if (color && g.colorName !== color) return false;
      if (season && !g.seasons.includes(season)) return false;
      if (formality && String(g.formality) !== formality) return false;
      if (place && g.availability !== place) return false;
      if (words.length === 0) return true;
      const text = [garmentLabel(g), g.subcategory, g.colorName, g.material, g.pattern, g.detail, g.lettering, g.brand, g.product?.name, g.product?.sku, ...g.styleTags].join(" ").toLocaleLowerCase("de");
      return words.every((w) => text.includes(w));
    });
    if (sort === "oft") return hits.sort((a, b) => b.wearCount - a.wearCount);
    if (sort === "zuletzt") return hits.sort((a, b) => (b.lastWornOn ?? "").localeCompare(a.lastWornOn ?? ""));
    return hits;
  }, [items, search, category, color, season, formality, place, sort]);
  const colors = useMemo(() => [ANY, ...[...new Set(items.map((g) => g.colorName).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "de")).map((c) => ({ value: c, label: c }))], [items]);
  const active = [["farbe", color], ["saison", SEASONS.find((o) => o.value === season && season)?.label], ["form", FORMALITY.find((o) => o.value === formality && formality)?.label], ["wo", PLACES.find((o) => o.value === place && place)?.label]]
    .filter((f): f is [string, string] => !!f[1]);
  const extra = active.length;
  // The search sign in the top bar leads here.
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (window.location.hash === "#suche") field.current?.focus(); }, []);
  const reset = () => { setQuery(""); filter({ q: "", art: "", farbe: "", saison: "", form: "", wo: "", sortiert: "" }); };

  return (
    <div className={cn(open && "lg:grid lg:grid-cols-[minmax(0,1fr)_26rem]")}>
      <div inert={!!open && !wide} className="page max-w-[100rem]">
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
          <div><h1>Closet</h1><p className="meta mt-1 text-muted">{items.length === 1 ? "1 Teil" : `${items.length} Teile`}</p></div>
          <Button onClick={openAddSheet}><Plus aria-hidden className="size-5" />Hinzufügen</Button>
        </div>
        {receiver && isPending(outfit) && (
          <Button className="mt-2 w-full" busy={outfit.busy !== null} onClick={() => filter({ neu: "outfit" })}>
            {outfit.busy === "scan" ? "Outfit-Foto wird gelesen …" : `Outfit-Foto: noch ${waiting === 1 ? "1 Teil" : `${waiting} Teile`} offen`}
          </Button>
        )}
        <div className="mt-5 flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Closet durchsuchen</span>
            <Search aria-hidden className="pointer-events-none absolute left-3 top-3.5 size-5 text-muted" />
            <Input ref={field} id="suche" type="search" value={query} placeholder="Name, Marke, Farbe" className="pl-10" onChange={(e) => { setQuery(e.target.value); filter({ q: e.target.value }); }} />
          </label>
          <Button onClick={() => setFilters(true)} aria-label={extra ? `Filter, ${extra} aktiv` : "Filter"} className="px-3"><SlidersHorizontal aria-hidden className="size-5" />{extra || null}</Button>
        </div>
        <div role="group" aria-label="Kategorie" className="no-bar -mx-4 mt-4 flex overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0">
          {[{ value: "", label: "Alle" }, ...CATEGORIES].map((c) => (
            <button key={c.value} type="button" aria-pressed={category === c.value} onClick={() => filter({ art: c.value })} className={cn("min-h-11 shrink-0 border-b-2 px-3 font-condensed text-action font-semibold uppercase transition-colors hover:text-ink", category === c.value ? "border-primary text-ink" : "border-transparent text-muted")}>{c.label}</button>
          ))}
        </div>
        {extra > 0 && (
          <div role="group" aria-label="Aktive Filter" className="mt-3 flex flex-wrap gap-2">
            {active.map(([name, label]) => <button key={name} type="button" onClick={() => filter({ [name]: "" })} aria-label={`Filter ${label} entfernen`} className="inline-flex min-h-11 items-center gap-2 bg-active px-3 text-small hover:bg-hover">{label}<X aria-hidden className="size-4" /></button>)}
          </div>
        )}
        <p role="status" className="sr-only">{shown.length} Teile</p>
        {shown.length === 0 ? (
          <div className="mt-10"><p>{items.length === 0 ? "Hier liegt noch nichts." : "Kein Teil passt zu dieser Auswahl."}</p>{items.length > 0 && <Button className="mt-4" onClick={reset}>Alle Teile zeigen</Button>}</div>
        ) : (
          <ul className="mt-5 grid grid-cols-2 gap-x-3 gap-y-7 sm:grid-cols-[repeat(auto-fill,minmax(10.5rem,1fr))] lg:gap-x-5">
            {shown.map((g) => <Tile key={g.id} item={g} selected={g.id === openId} onOpen={openItem} />)}
          </ul>
        )}
        <Link href="/schrank/statistik" className="mt-8 inline-flex min-h-11 items-center link">Was trage ich wirklich?</Link>
      </div>

      <aside aria-labelledby={open ? "teil-titel" : undefined} onKeyDown={(e) => { if (e.key === "Escape" && open) close(); }}
        className={cn("bg-background lg:sticky lg:top-0 lg:h-dvh lg:overflow-y-auto lg:border-l lg:border-line", open ? "fixed inset-0 z-40 overflow-y-auto overscroll-contain lg:z-auto" : "hidden")} data-cover={open ? "" : undefined}>
        {open && <ItemDetail key={open.id} item={open} items={items} canSearch={canSearch} canEdit={canEdit} hasAi={!!receiver} onClose={close} />}
      </aside>

      <Sheet open={filters} onOpenChange={setFilters} title="Filter" footer={<div className="flex flex-wrap gap-3"><Button size="tall" onClick={reset}>Zurücksetzen</Button><Button look="primary" size="tall" className="grow" onClick={() => setFilters(false)}>{shown.length === 1 ? "1 Teil zeigen" : `${shown.length} Teile zeigen`}</Button></div>}>
        <div className="space-y-6">
          <Choice legend="Sortieren" options={SORTS} value={sort} onChange={(v) => filter({ sortiert: v })} />
          <Choice legend="Farbe" options={colors} value={color} onChange={(v) => filter({ farbe: v })} />
          <Choice legend="Jahreszeit" options={SEASONS} value={season} onChange={(v) => filter({ saison: v })} />
          <Choice legend="Förmlichkeit" options={FORMALITY} value={formality} onChange={(v) => filter({ form: v })} />
          <Choice legend="Wo ist es?" options={PLACES} value={place} onChange={(v) => filter({ wo: v })} />
        </div>
      </Sheet>
      <Sheet open={adding === "link"} onOpenChange={(o) => { if (o) return; setChosen(undefined); filter({ neu: "" }); }} title="Teil aus einem Shop-Link" description="Für Kleidung, die du schon hast. Auch ausverkaufte Produkte gehen, solange es die Seite gibt.">
        <LinkImport items={items} start={chosen} onDone={() => { setChosen(undefined); filter({ neu: "" }); }} onOpen={(id) => filter({ neu: "", teil: id })} />
      </Sheet>
      {canSearch && (
        <Sheet open={adding === "suche"} onOpenChange={(o) => !o && filter({ neu: "" })} title="Produkt online suchen" description="Für Kleidung, die du schon hast. Gespeichert wird erst, was du bestätigst.">
          <ProductSearch words="" onPick={(url) => { setChosen(url); filter({ neu: "link" }); }} />
        </Sheet>
      )}
      {receiver && (
        <Sheet open={adding === "outfit"} onOpenChange={(o) => { if (o) return; if (outfit.pieces && !isPending(outfit)) scanDraft.discard(); filter({ neu: "" }); }} title="Teile aus einem Outfit-Foto" description="Gespeichert wird erst, was du bestätigst.">
          <OutfitScan canSearch={canSearch} owner={owner} receiver={receiver} items={items} onDone={() => filter({ neu: "" })} />
        </Sheet>
      )}
    </div>
  );
}
