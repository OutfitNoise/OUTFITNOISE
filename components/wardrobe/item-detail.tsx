"use client";
import { ArrowLeft, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { changePlanAction } from "@/app/actions/day";
import { analyzeItemAction, confirmItemAction, deleteItemAction, removeCutoutAction, setAvailabilityAction, wearHistoryAction } from "@/app/actions/wardrobe";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, IconButton, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { AnalysisErrorCode } from "@/lib/ai/errors";
import { garmentLabel } from "@/lib/domain/explain";
import { categoryLabel } from "@/lib/domain/labels";
import { searchWords } from "@/lib/domain/product-search";
import type { Availability } from "@/lib/domain/types";
import { wordFor } from "@/lib/domain/words";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { CropEditor } from "./crop-editor";
import { CutoutEditor } from "./cutout-editor";
import { ItemForm } from "./item-form";
import { LinkImport } from "./link-import";
import { PictureChange } from "./picture-change";
import { ProductSearch } from "./product-search";

const COLOR_PARTS = ["color", "secondaryColors", "printColors"] as const;
const PLACES = ["available", "laundry", "lent"] as const satisfies Availability[];

export function ItemDetail({ item, items, hasAi, canSearch, canEdit, onClose }: { canSearch: boolean; /** A picture model may remove backgrounds. */ canEdit: boolean; item: WardrobeItem; items: WardrobeItem[]; hasAi: boolean; onClose: () => void }) {
  const t = useT();
  const format = useFormat();
  const router = useRouter();
  const label = garmentLabel(t, item);
  const [mode, setMode] = useState<"view" | "edit" | "crop" | "shop" | "search" | "cutout" | "picture" | "delete">("view");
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
        setNote({ tone: "error", text: t("wardrobe.detail.notSaved") });
        setLocal(item.availability);
      }
    });
  const active = item.analysisStatus === "queued" || item.analysisStatus === "running";
  const estimated = Object.values(item.provenance).some((c) => c !== "confirmed");
  const facts = ([
    ["type", item.subcategory ?? categoryLabel(t, item.category)], ["fit", item.fit], ["material", item.material && wordFor(t, "materials", item.material)],
    ["pattern", item.pattern && wordFor(t, "patterns", item.pattern)], ["lettering", item.lettering], ["size", item.size], ["style", item.styleTags.join(", ")],
    ["seasons", item.seasons.map((s) => wordFor(t, "seasons", s)).join(", ")], ["rain", item.waterproof === null ? null : t(item.waterproof ? "wardrobe.detail.waterproof" : "wardrobe.detail.notWaterproof")],
    ["shopColor", item.product?.color], ["sku", item.product?.sku],
    ["shopPrice", item.product?.priceCents ? t("wardrobe.detail.priceOn", { price: format.price(item.product.priceCents), date: format.day(item.product.readAt) }) : null],
  ] as const).flatMap(([name, value]) => (value ? [[name, value] as const] : []));
  const cost = item.priceCents === null ? null : item.wearCount === 0 ? t("wardrobe.detail.noCost") : t("wardrobe.detail.cost", { price: format.price(item.priceCents / item.wearCount) });
  return (
    <article className="mx-auto max-w-xl px-4 pb-32 lg:pb-10">
      <header className="sticky top-0 z-10 -mx-4 flex items-center gap-1 border-b border-line bg-background px-2 pb-1 pt-[max(0.375rem,env(safe-area-inset-top))]">
        <IconButton label={t("wardrobe.detail.back")} onClick={onClose} autoFocus><ArrowLeft aria-hidden className="size-6" /></IconButton>
        <h2 id="teil-titel" className="min-w-0 truncate text-sub">{label}</h2>
      </header>
      {mode === "crop" ? <CropEditor item={item} label={label} onDone={() => { setMode("view"); router.refresh(); }} /> : mode === "cutout" ? null : (
        <div className="h-[min(26rem,52svh)] rounded-image bg-tile shadow-image p-4"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label }} large eager /></div>
      )}
      <div className="mt-4 space-y-5">
        {mode === "cutout" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>{t("wardrobe.detail.cutout")}</h3><Button look="plain" onClick={() => setMode("view")}>{t("common.cancel")}</Button></div>
            <CutoutEditor item={item} label={label} withAi={canEdit} onDone={() => { setMode("view"); setNote({ tone: "ok", text: t("wardrobe.detail.cutoutSaved") }); router.refresh(); }} />
          </div>
        )}
        {item.aiCutout && <p className="text-small text-muted">{t("wardrobe.detail.aiCutout")}</p>}
        {(item.brand || item.detail || item.notes) && <div>{item.brand && <p className="meta text-muted">{item.brand}</p>}{item.detail && <p>{item.detail}</p>}{item.notes && <p className="whitespace-pre-wrap text-secondary">{item.notes}</p>}</div>}

        {item.shopUrl && <a href={item.shopUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 link">{t("wardrobe.detail.inShop", { host: new URL(item.shopUrl).hostname.replace(/^www\./, "") })}<ExternalLink aria-hidden className="size-4" /></a>}

        {active && <p role="status" className="text-muted">{t(item.analysisStatus === "queued" ? "wardrobe.detail.queued" : "wardrobe.detail.running")}</p>}
        {item.analysisStatus === "failed" && (
          <div>
            <p>{t(item.colorName ? "wardrobe.detail.analysisFailed" : "wardrobe.detail.colorMissing")}</p>
            <p className="text-small text-muted">{t(`aiErrors.${(item.analysisError ?? "interrupted") as AnalysisErrorCode}`)}</p>
          </div>
        )}
        {mode === "view" && (
          <div className="flex flex-wrap gap-3">
            <Button look="primary" onClick={() => start(async () => { try { await changePlanAction("today", { pinnedItemId: item.id }); router.push("/"); } catch { setNote({ tone: "error", text: t("wardrobe.detail.notDone") }); } })} busy={busy}>{t("wardrobe.detail.wearToday")}</Button>
            <Link href={`/outfits/neu?teile=${item.id}`} className={buttonStyle()}>{t("wardrobe.detail.build")}</Link>
            {hasAi && !active && <Button onClick={() => attempt(() => analyzeItemAction(item.id))}>{t(item.analysisStatus === "none" ? "wardrobe.detail.analyze" : "wardrobe.detail.analyzeAgain")}</Button>}
            {estimated && !active && <Button onClick={() => attempt(() => confirmItemAction(item.id), t("wardrobe.detail.confirmed"))}>{t("wardrobe.detail.confirm")}</Button>}
            <Button onClick={() => { setNote(null); setMode("edit"); }}>{t("wardrobe.detail.edit")}</Button>
            <Button onClick={() => { setNote(null); setMode("picture"); }}>{t("wardrobe.picture.title")}</Button>
          </div>
        )}
        {mode === "view" && estimated && !active && <p className="text-small text-muted">{t("wardrobe.detail.confirmText")}</p>}
        <div aria-live="polite">{note && <Message tone={note.tone}>{note.text}</Message>}</div>

        {mode === "edit" ? <ItemForm item={item} onSaved={() => { setMode("view"); setNote({ tone: "ok", text: t("common.saved") }); router.refresh(); }} /> : mode === "shop" ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>{t("wardrobe.detail.shop")}</h3><Button look="plain" onClick={() => setMode("view")}>{t("common.cancel")}</Button></div>
            <LinkImport items={items} item={item} start={chosen} onDone={() => { setMode("view"); setNote({ tone: "ok", text: t("wardrobe.detail.taken") }); }} />
          </section>
        ) : mode === "search" ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>{t("wardrobe.detail.search")}</h3><Button look="plain" onClick={() => setMode("view")}>{t("common.cancel")}</Button></div>
            <ProductSearch words={searchWords(t, item)} itemId={item.id} onPick={(url) => { setChosen(url); setMode("shop"); }} />
          </section>
        ) : mode === "picture" ? (
          <section className="space-y-4">
            <div className="flex items-center justify-between gap-3"><h3>{t("wardrobe.picture.title")}</h3><Button look="plain" onClick={() => setMode("view")}>{t("common.cancel")}</Button></div>
            <PictureChange item={item} onDone={() => { setMode("view"); setNote({ tone: "ok", text: t("wardrobe.picture.saved") }); }} />
          </section>
        ) : mode === "cutout" ? null : (
          <>
            <dl className="border-t border-line">
              {COLOR_PARTS.map((part) => {
                const list = part === "color" ? (item.colorName ? [{ name: item.colorName, hex: item.colorHex ?? "" }] : []) : item[part];
                return list.length > 0 && (
                  <div key={part} className="flex justify-between gap-4 border-b border-line py-2.5">
                    <dt className="meta pt-0.5 text-muted">{t(`wardrobe.colors.${part}`)}</dt>
                    <dd className="text-right text-small">{list.map((c) => <span key={c.name} className="ml-2 inline-flex items-center gap-1.5"><span aria-hidden className="size-4 rounded-[min(var(--radius-badge),0.375rem)] bg-tile ring-1 ring-inset ring-control" style={c.hex ? { background: c.hex } : undefined} />{wordFor(t, "colors", c.name)}</span>)}</dd>
                  </div>
                );
              })}
              {facts.map(([name, value]) => <div key={name} className="flex justify-between gap-4 border-b border-line py-2.5"><dt className="meta pt-0.5 text-muted">{t(`wardrobe.detail.facts.${name}`)}</dt><dd className="text-right text-small">{value}</dd></div>)}
            </dl>
            <Choice<Availability> legend={t("wardrobe.detail.place")} options={PLACES.map((p) => ({ value: p, label: t(`wardrobe.places.${p}`) }))} value={availability} onChange={(v) => { setLocal(v); attempt(() => setAvailabilityAction(item.id, v)); }} hint={t("wardrobe.detail.placeText")} />
            <section>
              <h3>{t("wardrobe.detail.worn")}</h3>
              {history === null ? <p className="text-muted">{t("wardrobe.detail.loading")}</p> : history.length === 0 ? <p className="text-muted">{t("wardrobe.detail.noEntry")}</p> : (
                <details><summary className="min-h-11 py-2.5">{t("wardrobe.detail.wornDays", { count: history.length, date: format.fullDay(history[0]) })}</summary><ul className="text-muted">{history.map((d) => <li key={d}>{format.fullDay(d)}</li>)}</ul></details>
              )}
              {cost && <p className="text-small text-muted">{cost}</p>}
            </section>
            <div className="flex flex-wrap gap-3 border-t border-line pt-5">
              <p className="w-full text-small text-muted">{t("wardrobe.detail.toolsText")}</p>
              <Button onClick={() => { setNote(null); setChosen(undefined); setMode("shop"); }}>{t("wardrobe.detail.fromShop")}</Button>
              {canSearch && <Button onClick={() => { setNote(null); setMode("search"); }}>{t("wardrobe.detail.search")}</Button>}
              {item.mediaId && !item.hasCutout && mode !== "crop" && <Button onClick={() => setMode("crop")}>{t("wardrobe.detail.crop")}</Button>}
              {item.mediaId && !item.hasCutout && mode !== "crop" && <Button onClick={() => { setNote(null); setMode("cutout"); }}>{t("wardrobe.detail.cutout")}</Button>}
              {item.hasCutout && <Button busy={busy} onClick={() => attempt(() => removeCutoutAction(item.id), t("wardrobe.detail.originalBack"))}>{t("wardrobe.detail.original")}</Button>}
              {mode === "delete" ? (
                <div role="alertdialog" aria-label={t("wardrobe.detail.remove")} className="w-full space-y-3">
                  <p>{t("wardrobe.detail.removeText", { name: label })}</p>
                  <div className="flex gap-3">
                    <Button autoFocus onClick={() => setMode("view")}>{t("common.keep")}</Button>
                    <Button look="danger" busy={busy} onClick={() => attempt(async () => { await deleteItemAction(item.id); onClose(); })}>{t("wardrobe.detail.removeFinal")}</Button>
                  </div>
                </div>
              ) : <Button look="plain" className="text-error" onClick={() => setMode("delete")}>{t("common.delete")}</Button>}
            </div>
          </>
        )}
      </div>
    </article>
  );
}
