"use client";
import { CalendarHeart, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { planLookAction, saveOutfitAction } from "@/app/actions/day";
import { askForLooks } from "@/components/ask-for-looks";
import { GarmentPicture } from "@/components/garment-picture";
import { MiniCollage } from "@/components/today/collage";
import { Button, cn, Field, Input, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { slotLabel } from "@/lib/domain/explain";
import { SLOTS } from "@/lib/domain/types";
import type { Completion, Idea } from "@/lib/server/ai-looks";
import type { PieceView } from "@/lib/server/day-view";

const STEP = 30;
/** Something for the legs, something above it, and shoes. */
const isWhole = (pieces: PieceView[]) => {
  const has = (...slots: PieceView["slot"][]) => pieces.some((p) => slots.includes(p.slot));
  return has("shoes") && (has("dress") || (has("bottom") && has("top", "mid")));
};

/** `lead`: the piece in the closet this outfit begins with. */
export function Builder({ garments, start, lead, byAi }: { garments: PieceView[]; start: string[]; lead: string | null; byAi: boolean }) {
  const t = useT();
  const router = useRouter();
  /** What the person laid out. An idea only covers it, until they change a piece of it. */
  const [own, setOwn] = useState(start);
  const [ideas, setIdeas] = useState<Completion | null>(null);
  const [picked, setPicked] = useState<number | null>(null);
  /** Ideas for the same pieces that were there already. */
  const seen = useRef<string[][]>([]);
  const question = useRef(0);
  const [asking, setAsking] = useState(false);
  const [slot, setSlot] = useState<PieceView["slot"]>(() => (garments.some((g) => start.includes(g.id) && (g.slot === "top" || g.slot === "mid")) ? "bottom" : "top"));
  const [search, setSearch] = useState("");
  const [limit, setLimit] = useState(STEP);
  const [title, setTitle] = useState("");
  const [error, setError] = useState<{ text: string; wayOut?: boolean } | null>(null);
  const [busy, run] = useTransition();
  const idea = picked === null ? undefined : ideas?.looks[picked];
  const chosen = idea?.itemIds ?? own;
  const piecesOf = (ids: string[]) => ids.flatMap((id) => garments.find((g) => g.id === id) ?? []);
  const pieces = piecesOf(chosen);
  const whole = isWhole(pieces);
  const hits = garments.filter((g) => g.slot === slot && `${g.label} ${g.detail ?? ""}`.toLocaleLowerCase(t.locale).includes(search.toLocaleLowerCase(t.locale)));

  const changed = title !== "" || chosen.join() !== start.join();
  useEffect(() => {
    if (!changed) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [changed]);

  function toggle(piece: PieceView) {
    setError(null);
    setIdeas(null);
    setPicked(null);
    seen.current = [];
    // An answer that is still on its way belongs to other pieces.
    question.current++;
    setAsking(false);
    if (chosen.includes(piece.id)) return setOwn(chosen.filter((id) => id !== piece.id));
    if (piece.slot === "accessory") return setOwn([...chosen, piece.id]);
    // One garment per place; a dress replaces top and trousers and the other way round.
    const clears = (s: PieceView["slot"]) => s === piece.slot || (piece.slot === "dress" && (s === "top" || s === "bottom")) || (s === "dress" && (piece.slot === "top" || piece.slot === "bottom"));
    setOwn([...pieces.filter((p) => !clears(p.slot)).map((p) => p.id), piece.id]);
  }
  async function complete(withoutAi: boolean) {
    const mine = ++question.current;
    setError(null);
    setAsking(true);
    // The first idea is on the table as soon as it is written. The others join behind it, so that nothing moves under the finger.
    let arrived: Idea[] = [];
    const join = (more: Idea[], fromAi: boolean) => {
      const fresh = more.filter((idea) => !arrived.some((other) => other.itemIds.join() === idea.itemIds.join()));
      if (mine !== question.current || fresh.length === 0) return;
      if (arrived.length === 0) setPicked(0);
      arrived = [...arrived, ...fresh];
      seen.current.push(...fresh.map((idea) => idea.itemIds));
      setIdeas({ looks: arrived, byAi: fromAi });
    };
    const answer = await askForLooks<Idea, Completion>({ itemIds: own, shown: seen.current.slice(-20), withoutAi }, (idea) => join([idea], true));
    if (mine !== question.current) return;
    setAsking(false);
    if (answer?.done) join(answer.done.looks, answer.done.byAi);
    if (arrived.length > 0) return;
    setError({ text: answer?.done ? t("outfits.builder.noIdea") : answer?.error ?? t("outfits.builder.offline"), wayOut: byAi && !withoutAi });
  }
  const act = (work: () => Promise<{ ok: true } | { ok: false; text: string }>, next: string) => run(async () => {
    setError(null);
    const result = await work().catch(() => ({ ok: false as const, text: t("outfits.builder.offline") }));
    if (result.ok) router.push(next); else setError({ text: result.text });
  });
  const again = ideas?.byAi;
  return (
    <div className="mt-4 gap-10 lg:grid lg:grid-cols-[22rem_minmax(0,1fr)]">
      <div>
        <div className="h-64 rounded-image bg-tile shadow-image p-3 lg:h-96">
          {pieces.length > 0 ? <MiniCollage pieces={pieces} className="h-full w-full" /> : <p className="grid h-full place-items-center text-center text-small text-on-tile">{t("outfits.builder.first")}</p>}
        </div>
        <p className="sr-only" role="status">{pieces.length > 0 ? t("outfits.builder.chosen", { names: pieces.map((p) => p.label).join(", ") }) : t("outfits.builder.nothing")}</p>
        {ideas && (
          <div className="mt-3">
            <div role="group" aria-label={t("outfits.builder.ideas")} className="grid grid-cols-4 items-start gap-2">
              {ideas.looks.map((l, i) => {
                const name = l.title || t("outfits.builder.idea", { number: i + 1 });
                return (
                  <button key={l.itemIds.join()} type="button" aria-pressed={i === picked} aria-label={`${name}: ${piecesOf(l.itemIds).map((p) => p.label).join(", ")}`} onClick={() => { setError(null); setPicked(i); }} className="block min-w-0 text-left active:opacity-60">
                    <span className={cn("block rounded-image bg-tile p-1.5 shadow-image", i === picked && "ring-3 ring-primary")}><MiniCollage pieces={piecesOf(l.itemIds)} className="mx-auto h-18 w-full" /></span>
                    <span className="mt-1.5 line-clamp-2 block hyphens-auto break-words text-small">{name}</span>
                  </button>
                );
              })}
            </div>
            {idea?.reason && <p className="mt-2 text-small text-secondary">{idea.reason}</p>}
            {picked !== null && <Button look="plain" size="small" className="-ml-3" onClick={() => setPicked(null)}>{t("outfits.builder.onlyMine")}</Button>}
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          {/* The rules of the app would give the same ideas again. */}
          {(!ideas || byAi) && <Button look={whole ? "quiet" : "primary"} className="min-w-0 grow" busy={asking} disabled={asking || busy || own.length === 0} onClick={() => void complete(false)}>
            {!asking && <Sparkles aria-hidden className="size-5 shrink-0" />}<span className="min-w-0 hyphens-auto break-words">{t(asking ? "outfits.builder.completing" : again ? "outfits.builder.others" : byAi ? "outfits.builder.completeAi" : "outfits.builder.complete")}</span>
          </Button>}
          {whole && <Button look="primary" className="grow" disabled={busy || (asking && !idea)} onClick={() => act(() => planLookAction(chosen, lead), "/")}>{t("outfits.builder.today")}</Button>}
        </div>
        {pieces.length > 0 && !whole && !asking && !error && <p className="mt-2 text-small text-muted">{t("outfits.builder.hint")}</p>}
        <div role="status">{asking && byAi && <p className="mt-2 text-small text-muted">{t("outfits.builder.patience")}</p>}</div>
        {error && <Message tone="error" className="mt-2">{error.text}</Message>}
        {error?.wayOut && <Button size="small" className="mt-2" onClick={() => void complete(true)}>{t("outfits.builder.without")}</Button>}
        {whole && <div className="mt-4 flex items-end gap-3">
          <div className="min-w-0 flex-1"><Field label={t("outfits.builder.name")}><Input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} /></Field></div>
          <Button disabled={busy || (asking && !idea)} onClick={() => act(() => saveOutfitAction(chosen, title, "manual"), "/outfits")}>{t("outfits.builder.save")}</Button>
        </div>}
        {whole && <Button look="plain" size="small" className="mt-2 -ml-3" disabled={busy || (asking && !idea)} onClick={() => router.push(`/termine?teile=${chosen.join()}`)}><CalendarHeart aria-hidden className="size-4" />{t("outfits.builder.event")}</Button>}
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
