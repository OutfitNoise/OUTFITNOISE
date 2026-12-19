"use client";
import { ArrowRight, Camera } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, type ChangeEvent } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, buttonStyle, Choice, Message } from "@/components/ui";
import { shrinkPhoto } from "@/components/wardrobe/upload";
import type { RatingResult } from "@/lib/ai/schemas";
import { OCCASIONS, type OccasionId } from "@/lib/domain/day";
import type { PieceView } from "@/lib/server/day-view";

export type RatingView = { id: string; date: string; occasion: string; result: RatingResult; pieces: Record<string, PieceView> };
const CRITERIA = [["fit", "Sitz und Proportionen"], ["color", "Farben"], ["occasion", "Anlass"], ["coherence", "Stimmigkeit"]] as const;
const occasions = Object.entries(OCCASIONS).map(([value, { label }]) => ({ value: value as OccasionId, label }));

function Result({ rating }: { rating: RatingView }) {
  const { result, pieces } = rating;
  const [first, ...more] = result.changes;
  const [out, into] = [first?.outItemId, first?.inItemId].map((id) => (id ? pieces[id] : undefined));
  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-small text-muted">{first ? "Die eine Änderung, die am meisten bringt" : "Nichts ändern"}</h3>
        <p className="mt-1">{first?.text ?? "Hier gibt es keine Änderung, die es deutlich besser macht."}</p>
        {into && (
          <div className="mt-3 rounded-2xl bg-surface p-4">
            <div className="flex items-center justify-center gap-4">
              {out && <><span className="h-32 w-28 opacity-60"><GarmentPicture piece={out} eager /></span><ArrowRight aria-label="wird ersetzt durch" className="size-6" /></>}
              <span className="h-40 w-36"><GarmentPicture piece={into} eager /></span>
            </div>
            <p className="mt-2 text-center text-small">{into.label}</p>
            <Link href={`/outfits/neu?teile=${into.id}`} className={buttonStyle({ look: "primary", className: "mt-3 w-full" })}>Damit einen Look bauen</Link>
          </div>
        )}
      </div>
      {result.strengths.length > 0 && <div><h3 className="font-medium">Das funktioniert</h3><ul className="list-disc pl-5">{result.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {more.length > 0 && <div><h3 className="font-medium">Danach</h3><ul className="list-disc pl-5">{more.map((c) => <li key={c.text}>{c.text}</li>)}</ul></div>}
      <dl className="space-y-3">
        {CRITERIA.map(([key, label]) => (
          <div key={key}>
            <div className="flex flex-wrap justify-between gap-x-4"><dt>{label}</dt><dd>{result.criteria[key].score === null ? "nicht beurteilbar" : `${result.criteria[key].score} von 10`}</dd></div>
            <p className="text-small text-muted">{result.criteria[key].note}</p>
          </div>
        ))}
      </dl>
      {result.overall !== null && <p className="font-medium">Insgesamt {result.overall} von 10</p>}
    </div>
  );
}

export function Critique({ receiver, keepPhoto, ratings }: { receiver: string; keepPhoto: boolean; ratings: RatingView[] }) {
  const router = useRouter();
  const [photo, setPhoto] = useState<{ file: File; url: string; key: string } | null>(null);
  const [occasion, setOccasion] = useState<OccasionId | null>(null);
  const [state, setState] = useState<"idle" | "sending">("idle");
  const [error, setError] = useState("");
  const [latest, setLatest] = useState<string | null>(null);
  const result = useRef<HTMLHeadingElement>(null);
  function pick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ file, url: URL.createObjectURL(file), key: crypto.randomUUID() });
    setError("");
  }
  async function send() {
    if (!photo || !occasion) return;
    setState("sending");
    setError("");
    try {
      const body = new FormData();
      body.set("requestKey", photo.key);
      body.set("occasion", occasion);
      body.set("keepPhoto", String(keepPhoto));
      body.set("photo", await shrinkPhoto(photo.file), "photo");
      const response = await fetch("/api/ratings", { method: "POST", body }).catch(() => { throw new Error("Keine Verbindung. Dein Foto wurde nicht beurteilt."); });
      const answer = (await response.json().catch(() => ({}))) as { id?: string; error?: string };
      if (!response.ok || !answer.id) throw new Error(answer.error ?? "Die Beurteilung hat nicht geklappt.");
      URL.revokeObjectURL(photo.url);
      setPhoto(null);
      setLatest(answer.id);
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
        {photo && <img src={photo.url} alt="Dein Outfit-Foto" className="mx-auto max-h-96 rounded-2xl" />}
        <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: "w-full cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent" })}>
          <Camera aria-hidden className="size-5" />{photo ? "Anderes Foto" : "Foto vom ganzen Outfit"}
          <input type="file" accept="image/*" onChange={pick} className="sr-only" />
        </label>
        {photo && (
          <>
            <Choice legend="Wofür ziehst du das an?" options={occasions} value={occasion} onChange={setOccasion} />
            <p className="text-small text-muted">
              Das Foto und eine Liste freier Teile gehen an <strong className="font-medium text-ink">{receiver}</strong>. Was dort damit passiert, regelt dieser Anbieter. {keepPhoto ? "Garderobe bewahrt das Foto verschlüsselt auf." : "Garderobe speichert das Foto nicht, nur die Beurteilung."} <Link href="/einstellungen#stil" className="text-accent underline underline-offset-4">Ändern</Link>
            </p>
            <Button look="primary" size="tall" className="w-full" disabled={!occasion} busy={state === "sending"} onClick={send}>{state === "sending" ? "Wird beurteilt …" : "Senden und beurteilen"}</Button>
          </>
        )}
        <div aria-live="polite">{error && <Message tone="error">{error}</Message>}</div>
      </div>
      <h2 ref={result} tabIndex={-1} className={current ? "outline-none" : "sr-only"}>{current ? `Für: ${current.occasion}` : "Beurteilung"}</h2>
      {current && <Result rating={current} />}
      {older.length > 0 && (
        <section>
          <h2>Frühere Beurteilungen</h2>
          {older.map((r) => (
            <details key={r.id} className="border-b border-line">
              <summary className="min-h-11 py-3">{r.occasion}, {new Date(r.date).toLocaleDateString("de-DE", { day: "numeric", month: "long" })}</summary>
              <div className="pb-6 pt-2"><Result rating={r} /></div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
