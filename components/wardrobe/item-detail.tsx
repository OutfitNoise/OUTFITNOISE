"use client";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { changePlanAction } from "@/app/actions/day";
import { analyzeItemAction, confirmItemAction, deleteItemAction, removeCutoutAction, setAvailabilityAction, wearHistoryAction } from "@/app/actions/wardrobe";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, IconButton, Message } from "@/components/ui";
import { ANALYSIS_ERROR_MESSAGES, type AnalysisErrorCode } from "@/lib/ai/errors";
import { garmentLabel } from "@/lib/domain/explain";
import { CATEGORY_LABEL } from "@/lib/domain/labels";
import { searchWords } from "@/lib/domain/product-search";
import type { Availability } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { CropEditor } from "./crop-editor";
import { CutoutEditor } from "./cutout-editor";
import { ItemForm } from "./item-form";
import { LinkImport } from "./link-import";
import { ProductSearch } from "./product-search";
import { euro } from "./shop-product";

const AVAILABILITY = [{ value: "available", label: "Verfügbar" }, { value: "laundry", label: "In der Wäsche" }, { value: "lent", label: "Verliehen" }] as const;
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });

export function ItemDetail({ item, items, hasAi, canSearch, canEdit, onClose }: { canSearch: boolean; /** A picture model may remove backgrounds. */ canEdit: boolean; item: WardrobeItem; items: WardrobeItem[]; hasAi: boolean; onClose: () => void }) {
  const router = useRouter();
  const label = garmentLabel(item);
  const [mode, setMode] = useState<"view" | "edit" | "crop" | "shop" | "search" | "cutout" | "delete">("view");
  /** Page chosen in the online search. */
  const [chosen, setChosen] = useState<string>();
  const [history, setHistory] = useState<string[] | null>(null);
  const [availability, setLocal] = useState(item.availability);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, start] = useTransition();
  useEffect(() => {
    let current = true;
    wearHistoryAction(item.id).then((h) => current && setHistory(h), () => {});
    return () => { current = false; };
  }, [item.id]);

  const attempt = (work: () => Promise<unknown>, done?: string) =>
    start(async () => {
      try {
        await work();
        setNote(done ? { tone: "ok", text: done } : null);
        router.refresh();
      } catch {
        setNote({ tone: "error", text: "Nicht gespeichert. Prüfe deine Verbindung und versuch es noch einmal." });
        setLocal(item.availability);
      }
    });
  const active = item.analysisStatus === "queued" || item.analysisStatus === "running";
  const estimated = Object.values(item.provenance).some((c) => c !== "confirmed");
  const facts = [
    ["Art", item.subcategory ?? CATEGORY_LABEL[item.category]], ["Farbe", item.colorName], ["Material", item.material], ["Muster", item.pattern], ["Schriftzug", item.lettering], ["Größe", item.size],
    ["Jahreszeit", item.seasons.join(", ")], ["Regen", item.waterproof === null ? null : item.waterproof ? "wasserfest" : "nicht wasserfest"],
    ["Farbe laut Shop", item.product?.color], ["Artikelnummer", item.product?.sku],
    ["Preis im Shop", item.product?.priceCents ? `${euro(item.product.priceCents)} am ${new Date(item.product.readAt).toLocaleDateString("de-DE")}` : null],
  ].filter((f): f is [string, string] => !!f[1]);
  const cost = item.priceCents === null ? null : item.wearCount === 0 ? "Noch nie getragen, deshalb noch keine Kosten pro Tragen." : `${euro(item.priceCents / item.wearCount)} pro Tragen`;
  return (
    <article className="mx-auto max-w-xl px-4 pb-32 lg:pb-10">
      <header className="sticky top-0 z-10 -mx-4 flex items-center gap-1 border-b border-line bg-background px-2 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <IconButton label="Zurück zum Closet" onClick={onClose} autoFocus><ArrowLeft aria-hidden className="size-6" /></IconButton>
        <h2 id="teil-titel" className="min-w-0 truncate text-sub">{label}</h2>
      </header>
      {mode === "crop" ? <CropEditor item={item} label={label} onDone={() => { setMode("view"); router.refresh(); }} /> : mode === "cutout" ? null : (
        <div className="h-[min(26rem,52svh)] bg-tile p-4"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label }} large eager /></div>
      )}
      <div className="mt-4 space-y-5">
        {mode === "cutout" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>Hintergrund entfernen</h3><Button look="plain" onClick={() => setMode("view")}>Abbrechen</Button></div>
            <CutoutEditor item={item} label={label} withAi={canEdit} onDone={() => { setMode("view"); setNote({ tone: "ok", text: "Das freigestellte Bild ist gespeichert." }); router.refresh(); }} />
          </div>
        )}
        {item.aiCutout && <p className="text-small text-muted">Hintergrund von einer KI entfernt. Einzelheiten können abweichen.</p>}
        {(item.brand || item.detail) && <div>{item.brand && <p className="meta text-muted">{item.brand}</p>}{item.detail && <p>{item.detail}</p>}</div>}

        {item.shopUrl && <a href={item.shopUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 link">Im Shop ansehen ({new URL(item.shopUrl).hostname.replace(/^www\./, "")})<ExternalLink aria-hidden className="size-4" /></a>}

        {active && <p role="status" className="text-muted">{item.analysisStatus === "queued" ? "Wartet auf die Analyse." : "In Analyse."} Du kannst schon alles selbst eintragen.</p>}
        {item.analysisStatus === "failed" && (
          <div>
            <p>Dein Foto ist gespeichert. {item.colorName ? "Die Analyse hat nicht geklappt." : "Die Farbe fehlt noch."}</p>
            <p className="text-small text-muted">{ANALYSIS_ERROR_MESSAGES[(item.analysisError ?? "interrupted") as AnalysisErrorCode]}</p>
          </div>
        )}
        {mode === "view" && (
          <div className="flex flex-wrap gap-3">
            <Button look="primary" onClick={() => start(async () => { try { await changePlanAction("today", { pinnedItemId: item.id }); router.push("/"); } catch { setNote({ tone: "error", text: "Das hat nicht geklappt. Prüfe deine Verbindung." }); } })} busy={busy}>Heute damit</Button>
            <Link href={`/outfits/neu?teile=${item.id}`} className={buttonStyle()}>Look damit bauen</Link>
            {item.analysisStatus === "failed" && !item.colorName && <Button onClick={() => setMode("edit")}>Farbe wählen</Button>}
            {hasAi && !active && <Button onClick={() => attempt(() => analyzeItemAction(item.id))}>{item.analysisStatus === "none" ? "Foto analysieren" : "Erneut analysieren"}</Button>}
            {estimated && !active && <Button onClick={() => attempt(() => confirmItemAction(item.id), "Alle Angaben bestätigt.")}>Angaben stimmen</Button>}
          </div>
        )}
        <div aria-live="polite">{note && <Message tone={note.tone}>{note.text}</Message>}</div>

        {mode === "edit" ? <ItemForm item={item} onSaved={() => { setMode("view"); setNote({ tone: "ok", text: "Gespeichert." }); router.refresh(); }} /> : mode === "shop" ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>Daten vom Shop</h3><Button look="plain" onClick={() => setMode("view")}>Abbrechen</Button></div>
            <LinkImport items={items} item={item} start={chosen} onDone={() => { setMode("view"); setNote({ tone: "ok", text: "Übernommen." }); }} />
          </section>
        ) : mode === "search" ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>Online suchen</h3><Button look="plain" onClick={() => setMode("view")}>Abbrechen</Button></div>
            <ProductSearch words={searchWords(item)} itemId={item.id} onPick={(url) => { setChosen(url); setMode("shop"); }} />
          </section>
        ) : mode === "cutout" ? null : (
          <>
            <dl className="border-t border-line">
              {facts.map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-b border-line py-2.5"><dt className="meta pt-0.5 text-muted">{name}</dt><dd className="text-right text-small">{value}</dd></div>)}
            </dl>
            <Choice<Availability> legend="Wo ist es gerade?" options={AVAILABILITY} value={availability} onChange={(v) => { setLocal(v); attempt(() => setAvailabilityAction(item.id, v)); }} />
            <section>
              <h3>Getragen</h3>
              {history === null ? <p className="text-muted">Wird geladen …</p> : history.length === 0 ? <p className="text-muted">Noch kein Eintrag.</p> : (
                <details><summary className="min-h-11 py-2.5">{history.length === 1 ? "Einmal" : `An ${history.length} Tagen`}, zuletzt am {day(history[0])}</summary><ul className="text-muted">{history.map((d) => <li key={d}>{day(d)}</li>)}</ul></details>
              )}
              {cost && <p className="text-small text-muted">{cost}</p>}
            </section>
            <div className="flex flex-wrap gap-3 border-t border-line pt-5">
              <Button onClick={() => setMode("edit")}>Angaben ändern</Button>
              <Button onClick={() => { setNote(null); setChosen(undefined); setMode("shop"); }}>Daten vom Shop holen</Button>
              {canSearch && <Button onClick={() => { setNote(null); setMode("search"); }}>Online suchen</Button>}
              {item.mediaId && !item.hasCutout && mode !== "crop" && <Button onClick={() => setMode("crop")}>Ausschnitt anpassen</Button>}
              {item.mediaId && !item.hasCutout && mode !== "crop" && <Button onClick={() => { setNote(null); setMode("cutout"); }}>Hintergrund entfernen</Button>}
              {item.hasCutout && <Button busy={busy} onClick={() => attempt(() => removeCutoutAction(item.id), "Du siehst wieder dein Foto.")}>Originalfoto zeigen</Button>}
              {mode === "delete" ? (
                <div role="alertdialog" aria-label="Teil löschen" className="w-full space-y-3">
                  <p>{label} mit Foto löschen? Auch Looks damit verschwinden. Das lässt sich nicht zurücknehmen.</p>
                  <div className="flex gap-3">
                    <Button autoFocus onClick={() => setMode("view")}>Behalten</Button>
                    <Button look="danger" busy={busy} onClick={() => attempt(async () => { await deleteItemAction(item.id); onClose(); })}>Endgültig löschen</Button>
                  </div>
                </div>
              ) : <Button look="plain" className="text-error" onClick={() => setMode("delete")}>Löschen</Button>}
            </div>
          </>
        )}
      </div>
    </article>
  );
}
