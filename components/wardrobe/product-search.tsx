"use client";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { rejectProductsAction } from "@/app/actions/products";
import { Button, cn, Field, Input, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { say, saidOf, type Said } from "@/i18n/said";
import { MAX_QUERY, ranked } from "@/lib/domain/product-search";
import type { CandidateView, SearchResult } from "@/lib/server/product-search";
import { post } from "./piece-review";

type Search = { query: string; itemId: string | null; /** Something to buy, not a piece the person owns. */ wanted?: boolean; photo?: () => Promise<Blob> };
/** `queued`: a search for several garments has not reached this one yet. */
export type SearchState = { open: boolean; query: string; busy: "queued" | "search" | "compare" | null; result: SearchResult | null; note: { tone: "error" | "info"; text: Said; /** Why, when another place gave the reason. */ why?: Said } | null };
export const newSearch = (query: string): SearchState => ({ open: true, query, busy: null, result: null, note: null });

/** The results are shown first, the comparison with the photo follows. Reports every step and never fails. */
export async function runSearch({ query, itemId, wanted, photo }: Search, change: (part: Partial<SearchState>) => void): Promise<void> {
  change({ busy: "search", note: null, result: null });
  try {
    const found = await post<SearchResult>("/api/products/search", JSON.stringify({ query, itemId, wanted }), "products.search.offline");
    change({ result: found });
    if ((itemId || photo) && found.candidates.some((c) => c.picture)) {
      change({ busy: "compare" });
      const body = new FormData();
      body.set("searchId", found.id);
      if (itemId) body.set("itemId", itemId);
      if (photo) body.set("photo", await photo(), "photo");
      await post<Verdicts>("/api/products/compare", body, "products.search.compareOffline").then(
        ({ candidates }) => change({ result: { ...found, candidates: ranked(found.candidates.map((c) => ({ ...c, ...candidates.find((v) => v.url === c.url) }))) } }),
        (e: unknown) => change({ note: { tone: "info", text: { key: "products.search.notCompared" }, why: saidOf(e, "") } }),
      );
    }
  } catch (e) {
    change({ note: { tone: "error", text: saidOf(e, { key: "common.failedAgain" }) } });
  }
  change({ busy: null });
}

type Verdicts = { candidates: Pick<CandidateView, "url" | "match" | "reason">[] };

/**
 * Looks for a garment the person already owns, or without `onPick` for one they lack. Two steps: the results appear first, the comparison with the photo follows.
 * Nothing is taken over here; `onPick` leads to the same review as a link typed by hand.
 */
export function ProductSearch({ words, itemId = null, onPick }: { words: string; itemId?: string | null; onPick?: (url: string) => void }) {
  const [state, setState] = useState(() => newSearch(words));
  return <SearchPanel state={state} change={(part) => setState((s) => ({ ...s, ...part }))} itemId={itemId} onPick={onPick} />;
}

export function SearchPanel({ state, change, itemId = null, photo, onPick }: {
  state: SearchState; change: (part: Partial<SearchState>) => void; itemId?: string | null; /** Gives the picture of a garment that is not stored yet. */ photo?: () => Promise<Blob>; onPick?: (url: string) => void;
}) {
  const t = useT();
  const format = useFormat();
  const { query, busy, result, note } = state;
  const comparable = !!itemId || !!photo;
  function reject() {
    if (!result) return;
    rejectProductsAction(result.id).then(
      () => change({ result: null, note: { tone: "info", text: { key: onPick ? "products.search.rejected" : "products.search.rejectedWanted" } } }),
      () => change({ note: { tone: "error", text: { key: "products.search.retry" } } }),
    );
  }
  const shown = result?.candidates ?? [];
  const best = shown[0]?.match === "same" || shown[0]?.match === "likely" ? shown[0] : null;
  return (
    <section aria-label={t("products.search.label")} className="space-y-4">
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); if (!busy && query.trim().length > 1) void runSearch({ query, itemId, wanted: !onPick, photo }, change); }}>
        <Field label={t("products.search.what")} hint={t(comparable ? "products.search.hintCompare" : "products.search.hint")}>
          <Input maxLength={MAX_QUERY} value={query} placeholder={t("products.search.example")} disabled={busy !== null} onChange={(e) => change({ query: e.target.value })} />
        </Field>
        <Button type="submit" look={result ? "quiet" : "primary"} className="w-full" busy={busy === "search"} disabled={busy !== null || query.trim().length < 2}>{t(busy === "search" ? "products.search.searching" : result ? "products.search.again" : "products.search.start")}</Button>
      </form>
      <div aria-live="polite" className="space-y-2">
        {busy === "queued" && <p className="text-small text-muted">{t("products.search.queued")}</p>}
        {busy === "search" && <p className="text-small text-muted">{t("products.search.takes")}</p>}
        {busy === "compare" && <p className="text-small text-muted">{t("products.search.comparing", { count: shown.length })}</p>}
        {result && !busy && <p className="text-small text-muted">{t("products.search.results", { count: shown.length })}</p>}
        {note && <Message tone={note.tone}>{[note.text, note.why].flatMap((said) => (said ? say(t, said) : [])).join(" ")}</Message>}
      </div>
      {shown.length > 0 && (
        <>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(8.5rem,100%),1fr))] gap-x-3 gap-y-6">
            {shown.map((c) => (
              <li key={c.url} className="flex min-w-0 flex-col">
                <span className={cn("grid aspect-4/5 place-items-center rounded-image bg-tile shadow-image p-1", c === best && "outline-3 outline-primary")}>
                  {c.picture ? <img src={`data:image/webp;base64,${c.picture}`} alt="" className="size-full object-contain" /> : <span className="px-2 text-center text-small text-on-tile">{t("products.search.noPicture")}</span>}
                </span>
                {onPick && <p className="meta mt-2 text-muted">{c.match && c.match !== "different" ? t(`products.match.${c.match}`) : t(busy === "compare" ? "products.search.beingCompared" : "products.search.uncompared")}</p>}
                <p className={cn("line-clamp-3 hyphens-auto break-words type-name text-action", onPick ? "mt-0.5" : "mt-2")}>{c.name}</p>
                <p className="break-words text-small text-muted">{[c.brand, c.color, c.priceCents && format.price(c.priceCents)].filter(Boolean).join(" · ")}</p>
                {c.reason && <p className="mt-1 break-words text-small">{c.reason}</p>}
                <a href={c.url} target="_blank" rel="noopener noreferrer" className="mt-auto inline-flex min-h-11 min-w-0 items-center gap-1.5 text-small link" aria-label={t("products.search.view", { name: c.name, host: c.host })}><span className="truncate">{c.host}</span><ExternalLink aria-hidden className="size-4 shrink-0" /></a>
                {onPick && <Button size="small" look={c === best ? "primary" : "quiet"} aria-label={t("products.search.pickThis", { name: c.name, host: c.host })} disabled={busy !== null} onClick={() => onPick(c.url)}>{t("products.search.pick")}</Button>}
              </li>
            ))}
          </ul>
          <Button look="plain" className="w-full" disabled={busy !== null} onClick={reject}>{t("products.search.none")}</Button>
        </>
      )}
    </section>
  );
}
