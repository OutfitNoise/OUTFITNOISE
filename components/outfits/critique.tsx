"use client";
import { ArrowRight, AudioLines, Camera } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent } from "react";
import { rateAnswerAction } from "@/app/actions/chat";
import { Feedback } from "@/components/feedback";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, Message } from "@/components/ui";
import { checkDraft } from "@/components/wardrobe/outfit-draft";
import { shrinkPhoto } from "@/components/wardrobe/upload";
import { OCCASIONS, type OccasionId } from "@/lib/domain/day";
import { ANSWER_REASONS, type AnswerFeedback } from "@/lib/domain/feedback";
import { CRITERIA, type Change, type StoredRating } from "@/lib/domain/rating";
import type { PieceView } from "@/lib/server/day-view";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { WardrobeCheck } from "./wardrobe-check";

export type RatingView = { id: string; date: string; occasion: string; result: StoredRating; feedback: AnswerFeedback | null; pieces: Record<string, PieceView> };
const KIND = { styling: "Anders tragen", accessory: "Accessoire", swap: "Tausch" } as const;
const occasions = Object.entries(OCCASIONS).map(([value, { label }]) => ({ value: value as OccasionId, label }));
const list = "list-disc space-y-1 pl-5";

function ChangeBlock({ change, main, rating: { result, pieces } }: { change: Change; /** The most effective one. */ main?: boolean; rating: RatingView }) {
  const found = change.outIndex == null ? undefined : result.detections?.[change.outIndex];
  const outId = found ? found.itemId : change.outItemId;
  const [out, into] = [outId, change.inItemId].map((id) => (id ? pieces[id] : undefined));
  // With an own garment going out, the rest of the recognised look can come along.
  const rest = out ? (result.detections ?? []).flatMap((d) => (d.itemId && d.itemId !== out.id && pieces[d.itemId] ? [d.itemId] : [])) : [];
  const build = into && <Link href={`/outfits/neu?teile=${[...new Set([...rest, into.id])].join(",")}`} className={buttonStyle({ look: main ? "primary" : "quiet", className: "mt-3 w-full" })}>{rest.length ? "Tausch übernehmen" : "Damit einen Look bauen"}</Link>;
  return (
    <div>
      {change.kind && <p className="meta text-muted">{KIND[change.kind]}</p>}
      <p>{change.text}</p>
      {into && (
        <div className="mt-3 bg-tile p-4 text-on-tile">
          <div className="flex items-center justify-center gap-4">
            {out && <><span className="h-32 w-28 opacity-60"><GarmentPicture piece={out} eager /></span><ArrowRight aria-label="wird ersetzt durch" className="size-6" /></>}
            <span className="h-40 w-36"><GarmentPicture piece={into} eager /></span>
          </div>
          <p className="mt-2 text-center text-small">{[into.brand, into.label].filter(Boolean).join(" ")}</p>
          {main && build}
        </div>
      )}
      {into && !main && build}
    </div>
  );
}

function Result({ rating, owner, items, chat, canSearch }: { chat: boolean; canSearch: boolean; rating: RatingView; owner: string; items: WardrobeItem[] | null }) {
  const { result, pieces } = rating;
  const omitted = (what: string) => result.omit?.includes(what);
  const [first, ...more] = result.changes;
  const [next, rest] = [more.slice(0, 2), more.slice(2)];
  const look = result.alternative?.itemIds.map((id) => pieces[id]);
  const scores = !omitted("Noten");
  return (
    <div className="space-y-6">
      {(result.summary || (scores && result.overall !== null)) && (
        <div>
          {scores && result.overall !== null && <p className="font-condensed text-heading font-bold uppercase">Insgesamt {result.overall} von 10</p>}
          {result.summary && <p className="mt-1 max-w-prose">{result.summary}</p>}
        </div>
      )}
      {(first || !omitted("Verbesserungsvorschläge")) && (
        <div className="space-y-2">
          <h3>{first ? "Die eine Änderung, die am meisten bringt" : "Nichts ändern"}</h3>
          {first ? <ChangeBlock main change={first} rating={rating} /> : <p>Hier gibt es keine Änderung, die es deutlich besser macht.</p>}
        </div>
      )}
      {next.length > 0 && <div className="space-y-4"><h3>Danach</h3>{next.map((c) => <ChangeBlock key={c.text} change={c} rating={rating} />)}</div>}
      {rest.length > 0 && <details className="border-y border-line"><summary className="min-h-11 py-2.5">Weitere Vorschläge</summary><div className="space-y-4 pb-4 pt-1">{rest.map((c) => <ChangeBlock key={c.text} change={c} rating={rating} />)}</div></details>}
      {result.strengths.length > 0 && <div><h3>Das funktioniert</h3><ul className={list}>{result.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {look && look.every(Boolean) && (
        <div>
          <h3>Ein anderer Look aus deinem Closet</h3>
          <p>{result.alternative!.reason}</p>
          <ul className="mt-3 flex flex-wrap gap-2 bg-tile p-3 text-on-tile">
            {look.map((p) => <li key={p.id} className="w-24 text-small"><span className="block h-28"><GarmentPicture piece={p} /></span><span className="line-clamp-2 hyphens-auto break-words text-center">{p.label}</span></li>)}
          </ul>
          <Link href={`/outfits/neu?teile=${look.map((p) => p.id).join(",")}`} className={buttonStyle({ className: "mt-3 w-full" })}>Look öffnen</Link>
        </div>
      )}
      {result.shopping && <div><h3>Was fehlt</h3><p>{result.shopping}</p></div>}
      <dl className="space-y-3">
        {CRITERIA.map(([key, label]) => {
          const criterion = result.criteria[key];
          return criterion && (
            <div key={key} className="grid grid-cols-[1fr_auto] gap-x-4">
              <dt>{label}</dt>{scores && <dd className="font-mono text-small">{criterion.score === null ? "nicht beurteilbar" : `${criterion.score} von 10`}</dd>}
              <dd className="col-span-2 text-small text-muted">{criterion.note}</dd>
            </div>
          );
        })}
      </dl>
      {result.detections && result.detections.length > 0 && <WardrobeCheck canSearch={canSearch} owner={owner} ratingId={rating.id} detections={result.detections} pieces={pieces} items={items} />}
      {chat && <Link href={`/noise?beurteilung=${rating.id}`} className={buttonStyle({ className: "w-full" })}><AudioLines aria-hidden className="size-5" />Dazu etwas fragen</Link>}
      <details className="border-y border-line">
        <summary className="min-h-11 py-2.5">War die Beurteilung hilfreich?</summary>
        <div className="pb-4 pt-1"><Feedback legend="War die Beurteilung hilfreich?" reasons={ANSWER_REASONS} initial={rating.feedback} done="Danke. Das fließt in die nächste Antwort ein." save={(o) => rateAnswerAction({ about: "rating", id: rating.id, ...o })} /></div>
      </details>
    </div>
  );
}

export function Critique({ chat, canSearch, owner, receiver, keepPhoto, ratings, items }: { /** A text model is set up. */ chat: boolean; canSearch: boolean; owner: string; receiver: string; keepPhoto: boolean; ratings: RatingView[]; items: WardrobeItem[] }) {
  const router = useRouter();
  const [photo, setPhoto] = useState<{ file: File; url: string; key: string } | null>(null);
  const [occasion, setOccasion] = useState<OccasionId | null>(null);
  const [state, setState] = useState<"idle" | "sending">("idle");
  const [error, setError] = useState("");
  const { ratingId: latest, photo: checked } = checkDraft.useDraft(owner);
  const running = useRef<AbortController | null>(null);
  const result = useRef<HTMLHeadingElement>(null);
  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ file, url: URL.createObjectURL(file), key: crypto.randomUUID() });
    setError("");
  }
  /** Puts cut-outs of unclear garments next to the candidates. The rating is there already; this only sharpens the questions. */
  async function compare(id: string, body: FormData) {
    const failed = await fetch(`/api/ratings/${id}/compare`, { method: "POST", body }).then((r) => !r.ok, () => true);
    if (!checkDraft.hasRating(id)) return;
    checkDraft.change({ busy: null, error: failed ? "Der Bildvergleich hat nicht geklappt. Die Vorschläge beruhen nur auf Farbe und Art." : "" });
    router.refresh();
  }
  async function send() {
    if (!photo || !occasion) return;
    setState("sending");
    setError("");
    const { signal } = (running.current = new AbortController());
    try {
      const body = new FormData();
      body.set("requestKey", photo.key);
      body.set("occasion", occasion);
      body.set("keepPhoto", String(keepPhoto));
      body.set("photo", await shrinkPhoto(photo.file), "photo");
      const response = await fetch("/api/ratings", { method: "POST", body, signal }).catch(() => {
        if (signal.aborted) throw new Error("Abgebrochen. Was dein Anbieter schon gerechnet hat, kann er trotzdem zählen.");
        throw new Error("Keine Verbindung. Dein Foto wurde nicht beurteilt.");
      });
      const answer = (await response.json().catch(() => ({}))) as { id?: string; unclear?: boolean; error?: string };
      if (!response.ok || !answer.id) throw new Error(answer.error ?? "Die Beurteilung hat nicht geklappt.");
      checkDraft.discard();
      const picture = await checkDraft.open(photo.file).catch(() => null);
      checkDraft.change({ owner, ratingId: answer.id, photo: picture, busy: answer.unclear ? "scan" : null });
      if (answer.unclear) void compare(answer.id, body);
      URL.revokeObjectURL(photo.url);
      setPhoto(null);
      router.refresh();
      result.current?.focus();
    } catch (e) {
      setError((e as Error).message);
      // A failed request is settled; the next try is a new one.
      setPhoto({ ...photo, key: crypto.randomUUID() });
    } finally {
      setState("idle");
    }
  }
  const current = ratings.find((r) => r.id === latest);
  const older = ratings.filter((r) => r !== current);
  return (
    <div className="mt-5 space-y-8">
      <div className="space-y-5">
        {photo && <img src={photo.url} alt="Dein Outfit-Foto" className="mx-auto max-h-96" />}
        <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: "w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus" })}>
          <Camera aria-hidden className="size-5" />{photo ? "Anderes Foto" : "Foto vom ganzen Outfit"}
          <input type="file" accept="image/*" onChange={pick} className="sr-only" />
        </label>
        {photo && (
          <>
            <Choice legend="Wofür ziehst du das an?" options={occasions} value={occasion} onChange={setOccasion} />
            <p className="text-small text-muted">
              Das Foto, eine Liste freier Teile, dein Stilprofil, deine Memory-Einträge und dein Feedback gehen an <strong className="font-medium text-ink">{receiver}</strong>. Sind Teile unklar, folgt eine zweite Anfrage mit Ausschnitten aus dem Foto und Bildern ähnlicher Teile aus deinem Closet. Was dort damit passiert, regelt dieser Anbieter. {keepPhoto ? "OUTFITNOISE bewahrt das Foto verschlüsselt auf." : "OUTFITNOISE speichert das Foto nicht, nur die Beurteilung."} <Link href="/einstellungen#stil" className="link">Ändern</Link>
            </p>
            <Button look="primary" size="tall" className="w-full" disabled={!occasion} busy={state === "sending"} onClick={send}>{state === "sending" ? "Wird beurteilt …" : "Senden und beurteilen"}</Button>
            {state === "sending" && <Button look="plain" className="w-full" onClick={() => running.current?.abort()}>Abbrechen</Button>}
          </>
        )}
        <div aria-live="polite">{error && <Message tone="error">{error}</Message>}</div>
      </div>
      <h2 ref={result} tabIndex={-1} className={current ? "outline-none" : "sr-only"}>{current ? `Für: ${current.occasion}` : "Beurteilung"}</h2>
      {current && <Result rating={current} chat={chat} canSearch={canSearch} owner={owner} items={checked ? items : null} />}
      {older.length > 0 && (
        <section>
          <h2>Frühere Beurteilungen</h2>
          {older.map((r) => (
            <details key={r.id} className="border-b border-line">
              <summary className="min-h-11 py-3">{r.occasion}, {new Date(r.date).toLocaleDateString("de-DE", { day: "numeric", month: "long" })}</summary>
              <div className="pb-6 pt-2"><Result rating={r} chat={chat} canSearch={canSearch} owner={owner} items={null} /></div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
