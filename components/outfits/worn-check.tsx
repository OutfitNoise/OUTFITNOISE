"use client";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { recordWornAction } from "@/app/actions/rating";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, Field, Input, Message, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { PieceView } from "@/lib/server/day-view";

export type WornRecord = { day: string; itemIds: string[] };

/** Asks whether the recognised garments were worn. Nothing is recorded before the person confirms, and the rating does not need it. */
export function WornCheck({ ratingId, pieces, worn, today }: { ratingId: string; pieces: PieceView[]; worn: WornRecord | null; today: string }) {
  const t = useT();
  const { fullDay } = useFormat();
  const router = useRouter();
  /** What the person took out. Garments recognised later are in without another click. */
  const [out, setOut] = useState<string[]>([]);
  const [day, setDay] = useState(today);
  const [editing, setEditing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, start] = useTransition();
  const chosen = pieces.filter((p) => !out.includes(p.id));
  const save = (itemIds: string[]) => start(async () => {
    const ok = await recordWornAction({ ratingId, day, itemIds }).catch(() => false);
    setFailed(!ok);
    if (!ok) return;
    setEditing(false);
    router.refresh();
  });
  const change = () => {
    setOut(pieces.filter((p) => !worn!.itemIds.includes(p.id)).map((p) => p.id));
    setDay(worn!.day);
    setEditing(true);
  };
  return (
    <section aria-label={t("outfits.worn.title")} className="border-t border-line pt-5">
      <h3>{t("outfits.worn.title")}</h3>
      {worn && !editing ? (
        <div className="mt-2 space-y-3">
          <Message tone="ok">{t("outfits.worn.recorded", { count: worn.itemIds.length, date: fullDay(worn.day) })}</Message>
          <div className="flex flex-wrap gap-3">
            <Button size="small" disabled={busy} onClick={change}>{t("common.change")}</Button>
            <Button size="small" look="plain" busy={busy} disabled={busy} onClick={() => save([])}>{t("outfits.worn.undo")}</Button>
          </div>
        </div>
      ) : (
        <fieldset disabled={busy} className="mt-1 min-w-0 space-y-4">
          <legend className="sr-only">{t("outfits.worn.title")}</legend>
          <p className="text-small text-muted">{t("outfits.worn.text")}</p>
          <ul className="divide-y divide-line">
            {pieces.map((p) => (
              <li key={p.id} className="flex items-center gap-4 py-1">
                <span className="size-14 shrink-0 rounded-image bg-tile p-1 shadow-image"><GarmentPicture piece={p} /></span>
                <div className="min-w-0 flex-1 hyphens-auto break-words"><Toggle label={p.label} checked={!out.includes(p.id)} onChange={(on) => setOut(on ? out.filter((id) => id !== p.id) : [...out, p.id])} /></div>
              </li>
            ))}
          </ul>
          <Field label={t("outfits.worn.day")}><Input type="date" required max={today} value={day} onChange={(e) => setDay(e.target.value)} /></Field>
          <div className="flex flex-wrap gap-3">
            <Button busy={busy} disabled={busy || !chosen.length || !day || day > today} onClick={() => save(chosen.map((p) => p.id))}>{t("outfits.worn.confirm", { count: chosen.length })}</Button>
            {editing && <Button look="plain" onClick={() => setEditing(false)}>{t("common.cancel")}</Button>}
          </div>
        </fieldset>
      )}
      <div aria-live="polite">{failed && <Message tone="error" className="mt-3">{t("common.failedAgain")}</Message>}</div>
    </section>
  );
}
