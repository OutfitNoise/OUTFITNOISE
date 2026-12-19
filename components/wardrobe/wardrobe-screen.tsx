"use client";
import { Plus, Search, Shirt, SlidersHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Choice, cn, Input, Sheet } from "@/components/ui";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORIES } from "@/lib/domain/labels";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { ItemDetail } from "./item-detail";
import { discardDraft, isPending, openPieces, useOutfitDraft } from "./outfit-draft";
import { OutfitScan } from "./outfit-scan";
import { Upload } from "./upload";

const wideQuery = "(min-width: 64rem)";
const useWide = () => useSyncExternalStore(
  (done) => { const m = window.matchMedia(wideQuery); m.addEventListener("change", done); return () => m.removeEventListener("change", done); },
  () => window.matchMedia(wideQuery).matches, () => false,
);
const STATUS: Partial<Record<WardrobeItem["analysisStatus"], string>> = { queued: "Wartet", running: "In Analyse", failed: "Analyse fehlgeschlagen" };
const AWAY = { available: null, laundry: "In der Wäsche", lent: "Verliehen" } as const;
const ANY = { value: "", label: "Alle" };
const SEASONS = [ANY, { value: "frühling", label: "Frühling" }, { value: "sommer", label: "Sommer" }, { value: "herbst", label: "Herbst" }, { value: "winter", label: "Winter" }];
const FORMALITY = [ANY, { value: "1", label: "Sportlich" }, { value: "2", label: "Leger" }, { value: "3", label: "Gepflegt" }, { value: "4", label: "Förmlich" }, { value: "5", label: "Festlich" }];
const PLACES = [ANY, { value: "available", label: "Verfügbar" }, { value: "laundry", label: "In der Wäsche" }, { value: "lent", label: "Verliehen" }];

const Tile = memo(function Tile({ item, selected, onOpen }: { item: WardrobeItem; selected: boolean; onOpen: (id: string) => void }) {
  const state = STATUS[item.analysisStatus] ?? AWAY[item.availability];
  return (
    <li className="[contain-intrinsic-size:auto_11rem] [content-visibility:auto]">
      <button type="button" data-item={item.id} aria-current={selected || undefined} onClick={() => onOpen(item.id)} className="block w-full text-left active:opacity-60">
        <span className={cn("block aspect-4/5 rounded-xl bg-surface p-2", selected && "ring-3 ring-inset ring-accent", item.availability !== "available" && "opacity-60")}>
          <GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label: "" }} />
        </span>
        <span className="mt-1 line-clamp-2 block hyphens-auto break-words text-small">{garmentLabel(item)}</span>
        {state && <span className="block text-small text-muted">{state}</span>}
      </button>
    </li>
  );
});

export function WardrobeScreen({ owner, items, receiver }: { owner: string; items: WardrobeItem[]; /** Host of the AI provider that looks at photos. */ receiver: string | null }) {
  const router = useRouter();
  const params = useSearchParams();
  const wide = useWide();
  const pushed = useRef(false);
  const [filters, setFilters] = useState(false);
  const get = (name: string) => params.get(name) ?? "";
  const [query, setQuery] = useState(get("q"));
  const search = useDeferredValue(query);
  const openId = get("teil");
  const open = items.find((g) => g.id === openId);
  const adding = get("neu");
  const outfit = useOutfitDraft(owner);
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

  const [category, color, season, formality, place] = ["art", "farbe", "saison", "form", "wo"].map(get);
  const shown = useMemo(() => {
    const words = search.toLocaleLowerCase("de").split(/\s+/).filter(Boolean);
    return items.filter((g) => {
      if (category && g.category !== category) return false;
      if (color && g.colorName !== color) return false;
      if (season && !g.seasons.includes(season)) return false;
      if (formality && String(g.formality) !== formality) return false;
      if (place && g.availability !== place) return false;
      if (words.length === 0) return true;
      const text = [garmentLabel(g), g.subcategory, g.colorName, g.material, g.pattern, g.detail, g.brand, ...g.styleTags].join(" ").toLocaleLowerCase("de");
      return words.every((w) => text.includes(w));
    });
  }, [items, search, category, color, season, formality, place]);
  const colors = useMemo(() => [ANY, ...[...new Set(items.map((g) => g.colorName).filter((c): c is string => !!c))].sort((a, b) => a.localeCompare(b, "de")).map((c) => ({ value: c, label: c }))], [items]);
  const extra = [color, season, formality, place].filter(Boolean).length;
  const reset = () => { setQuery(""); filter({ q: "", art: "", farbe: "", saison: "", form: "", wo: "" }); };

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_28rem]">
      <div inert={!!open && !wide} className="mx-auto w-full max-w-5xl px-5 pb-28 pt-[max(0.5rem,env(safe-area-inset-top))] lg:pt-8">
        <div className="flex flex-wrap items-center justify-between">
          <h1>Schrank</h1>
          <Button look="plain" className="-mr-4" onClick={() => filter({ neu: "1" })}><Plus aria-hidden className="size-5" />Hinzufügen</Button>
        </div>
        {receiver && isPending(outfit) && (
          <Button className="mt-2 w-full" busy={outfit.busy !== null} onClick={() => filter({ neu: "outfit" })}>
            {outfit.busy === "scan" ? "Outfit-Foto wird gelesen …" : `Outfit-Foto: noch ${waiting === 1 ? "1 Teil" : `${waiting} Teile`} offen`}
          </Button>
        )}
        <div className="mt-2 flex gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Schrank durchsuchen</span>
            <Search aria-hidden className="pointer-events-none absolute left-3 top-3 size-5 text-muted" />
            <Input type="search" value={query} placeholder={`${items.length} Teile durchsuchen`} className="pl-10" onChange={(e) => { setQuery(e.target.value); filter({ q: e.target.value }); }} />
          </label>
          <Button onClick={() => setFilters(true)} aria-label={extra ? `Filter, ${extra} aktiv` : "Filter"} className="px-3"><SlidersHorizontal aria-hidden className="size-5" />{extra || null}</Button>
        </div>
        <div role="group" aria-label="Kategorie" className="no-bar -mx-5 mt-3 flex gap-2 overflow-x-auto px-5 py-1">
          {[{ value: "", label: "Alle" }, ...CATEGORIES].map((c) => (
            <button key={c.value} type="button" aria-pressed={category === c.value} onClick={() => filter({ art: c.value })} className={cn("min-h-11 shrink-0 rounded-full px-4 text-small active:opacity-60", category === c.value ? "bg-accent text-on-accent" : "bg-surface")}>{c.label}</button>
          ))}
        </div>
        <p role="status" className="sr-only">{shown.length} Teile</p>
        {shown.length === 0 ? (
          <div className="mt-10"><p>{items.length === 0 ? "Hier liegt noch nichts." : "Kein Teil passt zu dieser Auswahl."}</p>{items.length > 0 && <Button className="mt-4" onClick={reset}>Alle Teile zeigen</Button>}</div>
        ) : (
          <ul className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-x-3 gap-y-5 lg:grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))]">
            {shown.map((g) => <Tile key={g.id} item={g} selected={g.id === openId} onOpen={openItem} />)}
          </ul>
        )}
        <Link href="/schrank/statistik" className="mt-8 inline-flex min-h-11 items-center text-accent underline underline-offset-4">Was trage ich wirklich?</Link>
      </div>

      <aside aria-labelledby={open ? "teil-titel" : undefined} onKeyDown={(e) => { if (e.key === "Escape" && open) close(); }}
        className={cn("bg-paper lg:sticky lg:top-0 lg:block lg:h-dvh lg:overflow-y-auto lg:border-l lg:border-line lg:pt-4", open ? "fixed inset-0 z-40 overflow-y-auto overscroll-contain lg:z-auto" : "hidden")}>
        {open ? <ItemDetail key={open.id} item={open} hasAi={!!receiver} onClose={close} /> : <p className="hidden px-8 pt-24 text-center text-muted lg:block">Wähle ein Teil aus.</p>}
      </aside>

      <Sheet open={filters} onOpenChange={setFilters} title="Filter" footer={<div className="flex flex-wrap gap-3"><Button size="tall" onClick={reset}>Zurücksetzen</Button><Button look="primary" size="tall" className="grow" onClick={() => setFilters(false)}>{shown.length === 1 ? "1 Teil zeigen" : `${shown.length} Teile zeigen`}</Button></div>}>
        <div className="space-y-6">
          <Choice legend="Farbe" options={colors} value={color} onChange={(v) => filter({ farbe: v })} />
          <Choice legend="Jahreszeit" options={SEASONS} value={season} onChange={(v) => filter({ saison: v })} />
          <Choice legend="Förmlichkeit" options={FORMALITY} value={formality} onChange={(v) => filter({ form: v })} />
          <Choice legend="Wo ist es?" options={PLACES} value={place} onChange={(v) => filter({ wo: v })} />
        </div>
      </Sheet>
      <Sheet open={!!adding && adding !== "outfit"} onOpenChange={(o) => !o && filter({ neu: "" })} title="Teile hinzufügen" description="Ein Foto und die Kategorie genügen.">
        <Upload onDone={() => filter({ neu: "" })} />
        <div className="mt-5 border-t border-line pt-4">
          {receiver
            ? <Button look="plain" className="-ml-4" onClick={() => filter({ neu: "outfit" })}><Shirt aria-hidden className="size-5" />Alle Teile aus einem Outfit-Foto</Button>
            : <p className="text-small text-muted">Mit einem <Link href="/einstellungen#ki" className="text-accent underline underline-offset-4">eigenen KI-Anbieter</Link> liest Garderobe auch alle Teile aus einem Outfit-Foto.</p>}
        </div>
      </Sheet>
      {receiver && (
        <Sheet open={adding === "outfit"} onOpenChange={(o) => { if (o) return; if (outfit.pieces && !isPending(outfit)) discardDraft(); filter({ neu: "" }); }} title="Teile aus einem Outfit-Foto" description="Gespeichert wird erst, was du bestätigst.">
          <OutfitScan owner={owner} receiver={receiver} items={items} onDone={() => filter({ neu: "" })} />
        </Sheet>
      )}
    </div>
  );
}
