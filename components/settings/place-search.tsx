"use client";
import { MapPin } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { cn, Input, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { Place } from "@/lib/domain/places";

/** Long enough that a word is not sent letter by letter. */
const PAUSE_MS = 400;
const MIN_LETTERS = 3;

/** Search while typing: postcode, town or address. Arrow keys and Enter choose, as in every list of suggestions. */
export function PlaceSearch({ onPick }: { onPick: (place: Place) => void }) {
  const t = useT();
  const id = useId();
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; places: Place[] } | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState(0);
  const list = useRef<HTMLUListElement>(null);
  const asked = query.trim();
  const ready = asked.length >= MIN_LETTERS;
  useEffect(() => {
    if (!ready) return;
    const running = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/places", { method: "POST", body: JSON.stringify({ query: asked }), signal: running.signal });
        const answer = (await response.json()) as { places?: Place[]; error?: string };
        // An older answer never replaces the one for what is typed now.
        if (running.signal.aborted) return;
        setError(answer.places ? "" : (answer.error ?? t("errors.placesOffline")));
        setFound(answer.places ? { query: asked, places: answer.places } : null);
        setActive(0);
      } catch {
        if (running.signal.aborted) return;
        setFound(null);
        setError(t("common.offline.server"));
      }
    }, PAUSE_MS);
    return () => { clearTimeout(timer); running.abort(); };
  }, [asked, ready, t]);

  const places = ready ? (found?.places ?? []) : [];
  const searching = ready && !error && found?.query !== asked;
  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape" && query) { event.preventDefault(); setQuery(""); return; }
    if (!places.length || searching) return;
    if (event.key === "Enter") { event.preventDefault(); onPick(places[active]); return; }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (active + step + places.length) % places.length;
    setActive(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div className="mt-1">
      <Input
        role="combobox" aria-label={t("settings.profile.placeSearch")} aria-expanded={places.length > 0} aria-controls={`${id}-list`} aria-autocomplete="list" aria-describedby={`${id}-state`}
        aria-activedescendant={places.length ? `${id}-${active}` : undefined} autoComplete="off" autoCorrect="off" spellCheck={false} enterKeyHint="search" maxLength={100}
        value={query} placeholder={t("settings.profile.placeExample")} onKeyDown={onKey} onChange={(e) => { setQuery(e.target.value); setError(""); }}
      />
      <p id={`${id}-state`} role="status" className="mt-1 text-small text-muted">
        {searching ? t("settings.profile.placeSearching") : ready && found ? t("settings.profile.placeCount", { count: places.length }) : t("settings.profile.placeHint")}
      </p>
      <ul ref={list} id={`${id}-list`} role="listbox" aria-label={t("settings.profile.placeResults")} className={cn("mt-1 divide-y divide-line", searching && "opacity-60", !places.length && "hidden")}>
        {places.map((place, i) => (
          <li
            key={`${place.title}|${place.detail}`} id={`${id}-${i}`} role="option" aria-selected={i === active}
            className={cn("flex min-h-12 cursor-pointer items-center gap-3 px-2 py-2 hover:bg-hover active:bg-active", i === active && "bg-hover")} onClick={() => onPick(place)}
          >
            <MapPin aria-hidden className="size-5 shrink-0 text-muted" />
            <span className="min-w-0"><span className="block break-words">{place.title}</span><span className="block break-words text-small text-muted">{place.detail}</span></span>
          </li>
        ))}
      </ul>
      {ready && error && <Message tone="error" className="mt-2">{error}</Message>}
    </div>
  );
}
