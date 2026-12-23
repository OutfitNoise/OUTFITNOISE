"use client";
import { useState } from "react";
import { feedbackAction, saveOutfitAction } from "@/app/actions/day";
import { Feedback } from "@/components/feedback";
import { MiniCollage } from "@/components/today/collage";
import { Button, buttonStyle, Message, Sheet } from "@/components/ui";
import { useT } from "@/i18n/client";
import { FEEDBACK_REASONS, reasonLabel } from "@/lib/domain/feedback";
import type { ChatMessage } from "@/lib/server/chat";
import Link from "next/link";

/** One proposed look inside an answer. */
export function LookCard({ look, active, onUse }: { look: ChatMessage["looks"][number]; /** The conversation is about this one. */ active: boolean; onUse: () => void }) {
  const t = useT();
  const [saved, setSaved] = useState<"no" | "busy" | "yes">("no");
  const [error, setError] = useState("");
  const [rating, setRating] = useState(false);
  const { pieces, itemIds } = look;
  async function save() {
    setSaved("busy");
    const result = await saveOutfitAction(itemIds, look.title, "suggestion").catch(() => ({ ok: false as const, text: t("noise.card.offline") }));
    setSaved(result.ok ? "yes" : "no");
    setError(result.ok ? "" : result.text);
  }
  return (
    <li className="flex w-68 max-w-[85%] shrink-0 snap-start flex-col overflow-clip rounded-card border border-line bg-card shadow-card">
      {pieces
        ? <div className="bg-tile p-3 shadow-image"><MiniCollage pieces={pieces} className="h-60 w-full" /></div>
        : <p className="grid h-40 place-items-center bg-raised p-4 text-center text-small text-muted">{t("noise.card.gone")}</p>}
      <div className="flex flex-1 flex-col p-3">
        <h3>{look.title || t("noise.card.look")}</h3>
        <p className="mt-1 text-small text-secondary">{look.reason}</p>
        {pieces && (
          <>
            <p className="mb-3 mt-2 text-small text-muted">{pieces.map((p) => p.label).join(" · ")}</p>
            <div className="mt-auto space-y-2">
              <Button size="small" className="w-full" aria-pressed={active} onClick={onUse}>{t(active ? "noise.chat.about" : "noise.card.use")}</Button>
              <Button size="small" className="w-full" disabled={saved !== "no"} busy={saved === "busy"} onClick={save}>{t(saved === "yes" ? "noise.card.saved" : "noise.card.save")}</Button>
              <div className="-mx-1 flex justify-between">
                <Button size="small" look="plain" onClick={() => setRating(true)}>{t("noise.card.feedback")}</Button>
                <Link href={`/outfits/neu?teile=${itemIds.join(",")}`} className={buttonStyle({ look: "plain", size: "small" })}>{t("common.change")}</Link>
              </div>
            </div>
          </>
        )}
        <div aria-live="polite">{error && <Message tone="error" className="mt-2">{error}</Message>}</div>
      </div>
      <Sheet open={rating} onOpenChange={setRating} title={t("feedback.look")}>
        <Feedback legend={t("feedback.look")} reasons={FEEDBACK_REASONS} label={(id) => reasonLabel(t, id)} done={t("feedback.lookDone")} save={(o) => feedbackAction(itemIds, o.verdict, o.reasons, o.note)} />
      </Sheet>
    </li>
  );
}
