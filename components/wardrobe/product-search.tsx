"use client";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { rejectProductsAction } from "@/app/actions/products";
import { Button, cn, Field, Input, Message } from "@/components/ui";
import { MATCH_LABEL, MAX_QUERY, ranked } from "@/lib/domain/product-search";
import type { CandidateView, SearchResult } from "@/lib/server/product-search";
import { post } from "./piece-review";
import { euro } from "./shop-product";

type Search = { query: string; itemId: string | null; photo?: () => Promise<Blob> };
/** `queued`: a search for several garments has not reached this one yet. */
export type SearchState = { open: boolean; query: string; busy: "queued" | "search" | "compare" | null; result: SearchResult | null; note: { tone: "error" | "info"; text: string } | null };
export const newSearch = (query: string): SearchState => ({ open: true, query, busy: null, result: null, note: null });

/** The results are shown first, the comparison with the photo follows. Reports every step and never fails. */
export async function runSearch({ query, itemId, photo }: Search, change: (part: Partial<SearchState>) => void): Promise<void> {
  change({ busy: "search", note: null, result: null });
  try {
    const found = await post<SearchResult>("/api/products/search", JSON.stringify({ query, itemId }), "Keine Verbindung. Falls die Suche schon lief, zeigt dieselbe Suche gleich das Ergebnis.");
    change({ result: found });
    if ((itemId || photo) && found.candidates.some((c) => c.picture)) {
      change({ busy: "compare" });
      const body = new FormData();
      body.set("searchId", found.id);
      if (itemId) body.set("itemId", itemId);
      if (photo) body.set("photo", await photo(), "photo");
      await post<Verdicts>("/api/products/compare", body, "Keine Verbindung.").then(
        ({ candidates }) => change({ result: { ...found, candidates: ranked(found.candidates.map((c) => ({ ...c, ...candidates.find((v) => v.url === c.url) }))) } }),
        (e: Error) => change({ note: { tone: "info", text: `Die Treffer sind noch nicht mit deinem Foto verglichen. ${e.message}` } }),
      );
    }
  } catch (e) {
    change({ note: { tone: "error", text: (e as Error).message } });
  }
  change({ busy: null });
}

type Verdicts = { candidates: Pick<CandidateView, "url" | "match" | "reason">[] };

/**
 * Looks for a garment the person already owns. Two steps: the results appear first, the comparison with the photo follows.
 * Nothing is taken over here; `onPick` leads to the same review as a link typed by hand.
 */
export function ProductSearch({ words, itemId = null, onPick }: { words: string; itemId?: string | null; onPick: (url: string) => void }) {
  const [state, setState] = useState(() => newSearch(words));
  return <SearchPanel state={state} change={(part) => setState((s) => ({ ...s, ...part }))} itemId={itemId} onPick={onPick} />;
}

export function SearchPanel({ state, change, itemId = null, photo, onPick }: {
  state: SearchState; change: (part: Partial<SearchState>) => void; itemId?: string | null; /** Gives the picture of a garment that is not stored yet. */ photo?: () => Promise<Blob>; onPick: (url: string) => void;
}) {
  const { query, busy, result, note } = state;
  const comparable = !!itemId || !!photo;
  function reject() {
    if (!result) return;
    rejectProductsAction(result.id).then(
      () => change({ result: null, note: { tone: "info", text: "Diese Treffer kommen für dieses Teil nicht wieder. Ändere die Worte und such noch einmal, oder nimm einen Link." } }),
      () => change({ note: { tone: "error", text: "Keine Verbindung. Versuch es noch einmal." } }),
    );
  }
  const shown = result?.candidates ?? [];
  const best = shown[0]?.match === "same" || shown[0]?.match === "likely" ? shown[0] : null;
  return (
    <section aria-label="Online-Suche" className="space-y-4">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!busy && query.trim().length > 1) void runSearch({ query, itemId, photo }, change); }}>
        <Field label="Wonach suchen?" hint={`Nur diese Worte gehen in die Suche, kein Foto. ${comparable ? "Danach vergleicht dein KI-Anbieter die Shopbilder mit deinem Foto. " : ""}Beides kostet bei deinem Anbieter.`}>
          <Input maxLength={MAX_QUERY} value={query} placeholder="Marke, Aufdruck, Art, Farbe" disabled={busy !== null} onChange={(e) => change({ query: e.target.value })} />
        </Field>
        <Button type="submit" look={result ? "quiet" : "primary"} className="w-full" busy={busy === "search"} disabled={busy !== null || query.trim().length < 2}>{busy === "search" ? "Sucht …" : result ? "Noch einmal suchen" : "Online suchen"}</Button>
      </form>
      <div aria-live="polite" className="space-y-2">
        {busy === "queued" && <p className="text-small text-muted">Wartet, bis ein anderes Teil fertig ist.</p>}
        {busy === "search" && <p className="text-small text-muted">Das dauert meist unter einer Minute. Du kannst weggehen: Dieselbe Suche zeigt das Ergebnis danach ohne neue Kosten.</p>}
        {busy === "compare" && <p className="text-small text-muted">{shown.length} gefunden. Wird mit deinem Foto verglichen …</p>}
        {result && !busy && <p className="text-small text-muted">{shown.length === 0 ? "Nichts Passendes gefunden. Versuch andere Worte, etwa den Text auf dem Teil, oder nimm einen Link." : shown.length === 1 ? "Ein Treffer." : `${shown.length} Treffer.`}</p>}
        {note && <Message tone={note.tone}>{note.text}</Message>}
      </div>
      {shown.length > 0 && (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,100%),1fr))] gap-x-3 gap-y-6">
            {shown.map((c) => (
              <li key={c.url} className="flex min-w-0 flex-col">
                <span className={cn("grid aspect-4/5 place-items-center bg-tile p-1", c === best && "outline-3 outline-primary")}>
                  {c.picture ? <img src={`data:image/webp;base64,${c.picture}`} alt="" className="size-full object-contain" /> : <span className="px-2 text-center text-small text-on-tile">Kein Bild lesbar</span>}
                </span>
                <p className="meta mt-2 text-muted">{c.match && c.match !== "different" ? MATCH_LABEL[c.match] : busy === "compare" ? "Wird verglichen" : "Nicht verglichen"}</p>
                <p className="mt-0.5 line-clamp-3 hyphens-auto break-words font-condensed text-action font-semibold">{c.name}</p>
                <p className="break-words text-small text-muted">{[c.brand, c.color, c.priceCents && euro(c.priceCents)].filter(Boolean).join(" · ")}</p>
                {c.reason && <p className="mt-1 break-words text-small">{c.reason}</p>}
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex min-h-11 min-w-0 items-center gap-1.5 text-small link" aria-label={`${c.name} bei ${c.host} ansehen`}><span className="truncate">{c.host}</span><ExternalLink aria-hidden className="size-4 shrink-0" /></a>
                <Button size="small" look={c === best ? "primary" : "quiet"} aria-label={`Das ist es: ${c.name}, ${c.host}`} disabled={busy !== null} onClick={() => onPick(c.url)}>Das ist es</Button>
              </li>
            ))}
          </ul>
          <Button look="plain" className="w-full" disabled={busy !== null} onClick={reject}>Keiner davon</Button>
        </>
      )}
    </section>
  );
}
