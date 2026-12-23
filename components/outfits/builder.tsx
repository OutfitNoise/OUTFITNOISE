"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { saveOutfitAction } from "@/app/actions/day";
import { GarmentPicture } from "@/components/garment-picture";
import { MiniCollage } from "@/components/today/collage";
import { Button, cn, Field, Input, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { slotLabel } from "@/lib/domain/explain";
import { SLOTS } from "@/lib/domain/types";
import type { PieceView } from "@/lib/server/day-view";

const STEP = 30;
export function Builder({ garments, start }: { garments: PieceView[]; start: string[] }) {
  const t = useT();
  const router = useRouter();
  const [chosen, setChosen] = useState(start);
  const [slot, setSlot] = useState<PieceView["slot"]>("top");
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(STEP);
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [busy, run] = useTransition();
  const pieces = chosen.map((id) => garments.find((g) => g.id === id)!);
  const hits = garments.filter((g) => g.slot === slot && `${g.label} ${g.detail ?? ""}`.toLocaleLowerCase(t.locale).includes(search.toLocaleLowerCase(t.locale)));

  const changed = title !== "" || chosen.join() !== start.join();
  useEffect(() => {
    if (!changed) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [changed]);

  function toggle(piece: PieceView) {
    setError("");
    setChosen((ids) => {
      if (ids.includes(piece.id)) return ids.filter((id) => id !== piece.id);
      if (piece.slot === "accessory") return [...ids, piece.id];
      // One garment per place; a dress replaces top and trousers and the other way round.
      const clears = (s: PieceView["slot"]) => s === piece.slot || (piece.slot === "dress" && (s === "top" || s === "bottom")) || (s === "dress" && (piece.slot === "top" || piece.slot === "bottom"));
      return [...ids.filter((id) => !clears(garments.find((g) => g.id === id)!.slot)), piece.id];
    });
  }
  const save = () => run(async () => {
    const result = await saveOutfitAction(chosen, title, "manual").catch(() => ({ ok: false as const, text: t("outfits.builder.offline") }));
    if (result.ok) router.push("/outfits"); else setError(result.text);
  });
  return (
    <div className="mt-4 gap-10 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div>
        <div className="h-72 rounded-image bg-tile shadow-image p-3 lg:h-120">
          {pieces.length > 0 ? <MiniCollage pieces={pieces} className="h-full w-full" /> : <p className="grid h-full place-items-center text-center text-small text-on-tile">{t("outfits.builder.first")}</p>}
        </div>
        <p className="sr-only" role="status">{pieces.length > 0 ? t("outfits.builder.chosen", { names: pieces.map((p) => p.label).join(", ") }) : t("outfits.builder.nothing")}</p>
        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div className="min-w-40 flex-1"><Field label={t("outfits.builder.name")}><Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></Field></div>
          <Button look="primary" busy={busy} disabled={pieces.length === 0} onClick={save}>{t("outfits.builder.save")}</Button>
        </div>
        {error && <Message tone="error" className="mt-2">{error}</Message>}
      </div>
      <div className="mt-6 lg:mt-0">
        <div role="group" aria-label={t("outfits.builder.what")} className="no-bar -mx-4 flex overflow-x-auto border-b border-line px-4 py-1 lg:mx-0 lg:flex-wrap lg:px-0">
          {SLOTS.map((s) => (
            <button key={s} type="button" aria-pressed={slot === s} onClick={() => { setSlot(s); setLimit(STEP); }} className={cn("min-h-11 shrink-0 border-b-2 px-3 type-navigation text-action transition-colors hover:text-ink", slot === s ? "border-primary text-ink" : "border-transparent text-muted")}>{slotLabel(t, s)}</button>
          ))}
        </div>
        <Input type="search" aria-label={t("outfits.builder.search", { slot: slotLabel(t, slot) })} placeholder={t("common.search")} className="mt-3" value={search} onChange={(e) => { setSearch(e.target.value); setLimit(STEP); }} />
        {hits.length === 0 && <p className="mt-6 text-muted">{t("outfits.builder.empty")}</p>}
        <ul className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(6.5rem,1fr))] gap-3">
          {hits.slice(0, limit).map((g) => (
            <li key={g.id}>
              <button type="button" aria-pressed={chosen.includes(g.id)} onClick={() => toggle(g)} className="block w-full text-left active:opacity-60">
                <span className={cn("block aspect-4/5 rounded-image bg-tile shadow-image p-2", chosen.includes(g.id) && "ring-3 ring-primary")}><GarmentPicture piece={g} /></span>
                <span className="mt-1 line-clamp-2 block hyphens-auto break-words text-small">{g.label}</span>
              </button>
            </li>
          ))}
        </ul>
        {hits.length > limit && <Button className="mt-5 w-full" onClick={() => setLimit(limit + STEP)}>{t("outfits.builder.more")}</Button>}
      </div>
    </div>
  );
}
