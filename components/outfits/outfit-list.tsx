"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { planLookAction, unsaveOutfitAction } from "@/app/actions/day";
import { MiniCollage } from "@/components/today/collage";
import { Button, buttonStyle, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { PieceView } from "@/lib/server/day-view";

export type OutfitCard = { id: string; title: string | null; saved: boolean; wornDays: string[]; pieces: PieceView[]; missing: string[] };

export function OutfitList({ cards }: { cards: OutfitCard[] }) {
  const t = useT();
  const { monthDay } = useFormat();
  const router = useRouter();
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [busy, start] = useTransition();
  if (cards.length === 0) return <p className="mt-10 text-muted">{t("outfits.list.empty")}</p>;
  const wear = (card: OutfitCard) => start(async () => {
    const result = await planLookAction(card.pieces.map((p) => p.id)).catch(() => ({ ok: false as const, text: t("common.offline.server") }));
    if (result.ok) router.push("/"); else setError({ id: card.id, text: result.text });
  });
  return (
    <ul className="mt-8 grid gap-x-4 gap-y-10 min-[22rem]:grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
      {cards.map((card) => {
        const title = card.title ?? (card.wornDays[0] ? t("outfits.list.wornOn", { date: monthDay(card.wornDays[0]) }) : t("outfits.list.saved"));
        return (
          <li key={card.id}>
            <div className="rounded-image bg-tile shadow-image p-3"><MiniCollage pieces={card.pieces} className="h-44 w-full md:h-60" /></div>
            <h2 className="mt-3 text-sub">{title}</h2>
            <p className="sr-only">{card.pieces.map((p) => p.label).join(", ")}</p>
            <p className="text-small text-muted">{card.missing.length > 0 ? t("outfits.list.missing", { names: card.missing.join(", ") }) : card.title && card.wornDays.length > 0 ? t("outfits.list.lastOn", { date: monthDay(card.wornDays[0]) }) : card.wornDays.length > 1 ? t("outfits.list.wornTimes", { count: card.wornDays.length }) : ""}</p>
            {error?.id === card.id && <Message tone="error">{error.text}</Message>}
            <div className="mt-2 flex flex-wrap gap-2">
              <Button size="small" disabled={busy || card.missing.length > 0} onClick={() => wear(card)}>{t("outfits.list.today")}</Button>
              {/* By then, a piece from the laundry is clean again. */}
              <Link href={`/termine?teile=${card.pieces.map((p) => p.id).join()}`} className={buttonStyle({ size: "small" })}>{t("outfits.list.event")}</Link>
              {card.saved && <Button size="small" look="plain" disabled={busy} onClick={() => start(async () => { await unsaveOutfitAction(card.id).catch(() => setError({ id: card.id, text: t("outfits.list.notSaved") })); router.refresh(); })}>{t("outfits.list.unsave")}</Button>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
