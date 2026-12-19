"use client";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { changePlanAction } from "@/app/actions/day";
import { analyzeItemAction, confirmItemAction, deleteItemAction, setAvailabilityAction, wearHistoryAction } from "@/app/actions/wardrobe";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Choice, IconButton, Message } from "@/components/ui";
import { ANALYSIS_ERROR_MESSAGES, type AnalysisErrorCode } from "@/lib/ai/errors";
import { garmentLabel } from "@/lib/domain/explain";
import type { Availability } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { CropEditor } from "./crop-editor";
import { ItemForm } from "./item-form";

const AVAILABILITY = [{ value: "available", label: "Verfügbar" }, { value: "laundry", label: "In der Wäsche" }, { value: "lent", label: "Verliehen" }] as const;
const day = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE", { day: "numeric", month: "long", year: "numeric" });

export function ItemDetail({ item, hasAi, onClose }: { item: WardrobeItem; hasAi: boolean; onClose: () => void }) {
  const router = useRouter();
  const label = garmentLabel(item);
  const [mode, setMode] = useState<"view" | "edit" | "crop" | "delete">("view");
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
  const facts = [item.brand, item.material, item.pattern, item.waterproof === true ? "wasserfest" : null, item.seasons.join(", ")].filter(Boolean).join(" · ");
  const cost = item.priceCents === null ? null : item.wearCount === 0 ? "Noch nie getragen, deshalb noch keine Kosten pro Tragen." : `${(item.priceCents / item.wearCount / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" })} pro Tragen`;
  return (
    <article className="mx-auto max-w-xl px-5 pb-32 lg:pb-10">
      <header className="sticky top-0 z-10 -mx-5 flex items-center gap-1 bg-paper px-2 pb-1 pt-[max(0.25rem,env(safe-area-inset-top))]">
        <IconButton label="Zurück zum Schrank" onClick={onClose} autoFocus><ArrowLeft aria-hidden className="size-6" /></IconButton>
        <h2 id="teil-titel" className="min-w-0 truncate">{label}</h2>
      </header>
      {mode === "crop" ? <CropEditor item={item} label={label} onDone={() => { setMode("view"); router.refresh(); }} /> : (
        <div className="h-[min(26rem,52svh)] rounded-2xl bg-surface p-4"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label }} large eager /></div>
      )}
      <div className="mt-4 space-y-5">
        {(item.detail || facts) && <p>{item.detail}{item.detail && facts && <br />}<span className="text-muted">{facts}</span></p>}

        {item.shopUrl && <a href={item.shopUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 text-accent underline underline-offset-4">Im Shop ansehen ({new URL(item.shopUrl).hostname.replace(/^www\./, "")})<ExternalLink aria-hidden className="size-4" /></a>}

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
            {item.analysisStatus === "failed" && !item.colorName && <Button onClick={() => setMode("edit")}>Farbe wählen</Button>}
            {hasAi && !active && <Button onClick={() => attempt(() => analyzeItemAction(item.id))}>{item.analysisStatus === "none" ? "Foto analysieren" : "Erneut analysieren"}</Button>}
            {estimated && !active && <Button onClick={() => attempt(() => confirmItemAction(item.id), "Alle Angaben bestätigt.")}>Angaben stimmen</Button>}
          </div>
        )}
        <div aria-live="polite">{note && <Message tone={note.tone}>{note.text}</Message>}</div>

        {mode === "edit" ? <ItemForm item={item} onSaved={() => { setMode("view"); setNote({ tone: "ok", text: "Gespeichert." }); router.refresh(); }} /> : (
          <>
            <Choice<Availability> legend="Wo ist es gerade?" options={AVAILABILITY} value={availability} onChange={(v) => { setLocal(v); attempt(() => setAvailabilityAction(item.id, v)); }} />
            <section>
              <h3 className="font-medium">Getragen</h3>
              {history === null ? <p className="text-muted">Wird geladen …</p> : history.length === 0 ? <p className="text-muted">Noch kein Eintrag.</p> : (
                <details><summary className="min-h-11 py-2.5">{history.length === 1 ? "Einmal" : `An ${history.length} Tagen`}, zuletzt am {day(history[0])}</summary><ul className="text-muted">{history.map((d) => <li key={d}>{day(d)}</li>)}</ul></details>
              )}
              {cost && <p className="text-small text-muted">{cost}</p>}
            </section>
            <div className="flex flex-wrap gap-3 border-t border-line pt-5">
              <Button onClick={() => setMode("edit")}>Angaben ändern</Button>
              {item.mediaId && !item.hasCutout && mode !== "crop" && <Button onClick={() => setMode("crop")}>Ausschnitt anpassen</Button>}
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
