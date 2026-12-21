"use client";
import { useState } from "react";
import { feedbackAction, saveOutfitAction } from "@/app/actions/day";
import { Feedback } from "@/components/feedback";
import { MiniCollage } from "@/components/today/collage";
import { Button, buttonStyle, Message, Sheet } from "@/components/ui";
import { FEEDBACK_REASONS } from "@/lib/domain/feedback";
import type { ChatMessage } from "@/lib/server/chat";
import Link from "next/link";

/** One proposed look inside an answer. */
export function LookCard({ look, active, onUse }: { look: ChatMessage["looks"][number]; /** The conversation is about this one. */ active: boolean; onUse: () => void }) {
  const [saved, setSaved] = useState<"no" | "busy" | "yes">("no");
  const [error, setError] = useState("");
  const [rating, setRating] = useState(false);
  const { pieces, itemIds } = look;
  async function save() {
    setSaved("busy");
    const result = await saveOutfitAction(itemIds, look.title, "suggestion").catch(() => ({ ok: false as const, text: "Keine Verbindung. Der Look ist nicht gespeichert." }));
    setSaved(result.ok ? "yes" : "no");
    setError(result.ok ? "" : result.text);
  }
  return (
    <li className="flex w-68 max-w-[85%] shrink-0 snap-start flex-col border border-line">
      {pieces
        ? <div className="bg-tile p-3"><MiniCollage pieces={pieces} className="h-60 w-full" /></div>
        : <p className="grid h-40 place-items-center bg-raised p-4 text-center text-small text-muted">Ein Teil aus diesem Look gibt es nicht mehr.</p>}
      <div className="flex flex-1 flex-col p-3">
        <h3>{look.title || "Look"}</h3>
        <p className="mt-1 text-small text-secondary">{look.reason}</p>
        {pieces && (
          <>
            <p className="mb-3 mt-2 text-small text-muted">{pieces.map((p) => p.label).join(" · ")}</p>
            <div className="mt-auto space-y-2">
              <Button size="small" className="w-full" aria-pressed={active} onClick={onUse}>{active ? "Darüber sprecht ihr" : "Damit weiter"}</Button>
              <Button size="small" className="w-full" disabled={saved !== "no"} busy={saved === "busy"} onClick={save}>{saved === "yes" ? "Liegt unter Outfits" : "Merken"}</Button>
              <div className="-mx-1 flex justify-between">
                <Button size="small" look="plain" onClick={() => setRating(true)}>Feedback</Button>
                <Link href={`/outfits/neu?teile=${itemIds.join(",")}`} className={buttonStyle({ look: "plain", size: "small" })}>Ändern</Link>
              </div>
            </div>
          </>
        )}
        <div aria-live="polite">{error && <Message tone="error" className="mt-2">{error}</Message>}</div>
      </div>
      <Sheet open={rating} onOpenChange={setRating} title="Wie findest du ihn?">
        <Feedback legend="Wie findest du ihn?" reasons={FEEDBACK_REASONS} done="Gemerkt. Unter Noise AI Memory kannst du Gelerntes ändern." save={(o) => feedbackAction(itemIds, o.verdict, o.reasons, o.note)} />
      </Sheet>
    </li>
  );
}
