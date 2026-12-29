"use client";
import { ArrowRight, AudioLines, Camera } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { rateAnswerAction } from "@/app/actions/chat";
import { Feedback } from "@/components/feedback";
import { GarmentPicture } from "@/components/garment-picture";
import { Area, Button, buttonStyle, Choice, Field, Input, Message } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { say, saidOf, Told, type Said } from "@/i18n/said";
import { checkDraft } from "@/components/wardrobe/outfit-draft";
import { holdPhoto } from "@/components/photo-file";
import { photoForRating } from "@/components/shared-content";
import { shrinkPhoto } from "@/components/wardrobe/upload";
import { OCCASION_IDS, occasionLabel, type OccasionId } from "@/lib/domain/day";
import { ANSWER_REASONS, answerReasonLabel, type AnswerFeedback } from "@/lib/domain/feedback";
import { CRITERIA, type Change, type OMITTABLE, type StoredRating } from "@/lib/domain/rating";
import type { PieceView } from "@/lib/server/day-view";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { WardrobeCheck } from "./wardrobe-check";
import { WornCheck, type WornRecord } from "./worn-check";

export type RatingView = { id: string; date: string; occasion: string; note: string | null; result: StoredRating; feedback: AnswerFeedback | null; worn: WornRecord | null; pieces: Record<string, PieceView> };
const list = "list-disc space-y-1 pl-5";

function ChangeBlock({ change, main, rating: { result, pieces } }: { change: Change; /** The most effective one. */ main?: boolean; rating: RatingView }) {
  const t = useT();
  const found = change.outIndex == null ? undefined : result.detections?.[change.outIndex];
  const outId = found ? found.itemId : change.outItemId;
  const [out, into] = [outId, change.inItemId].map((id) => (id ? pieces[id] : undefined));
  // With an own garment going out, the rest of the recognised look can come along.
  const rest = out ? (result.detections ?? []).flatMap((d) => (d.itemId && d.itemId !== out.id && pieces[d.itemId] ? [d.itemId] : [])) : [];
  const build = into && <Link href={`/outfits/neu?teile=${[...new Set([...rest, into.id])].join(",")}`} className={buttonStyle({ look: main ? "primary" : "quiet", className: "mt-3 w-full" })}>{t(rest.length ? "outfits.critique.takeSwap" : "outfits.critique.build")}</Link>;
  return (
    <div>
      {change.kind && <p className="meta text-muted">{t(`outfits.critique.kind.${change.kind}`)}</p>}
      <p>{change.text}</p>
      {into && (
        <div className="mt-3 rounded-image bg-tile shadow-image p-4 text-on-tile">
          <div className="flex items-center justify-center gap-4">
            {out && <><span className="h-32 w-28 opacity-60"><GarmentPicture piece={out} eager /></span><ArrowRight aria-label={t("outfits.critique.replacedBy")} className="size-6" /></>}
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

function Result({ rating, owner, items, chat, canSearch, today }: { today: string; chat: boolean; canSearch: boolean; rating: RatingView; owner: string; items: WardrobeItem[] | null }) {
  const t = useT();
  const { result, pieces } = rating;
  const omitted = (what: (typeof OMITTABLE)[number]) => result.omit?.includes(what);
  const [first, ...more] = result.changes;
  const [next, rest] = [more.slice(0, 2), more.slice(2)];
  const look = result.alternative?.itemIds.map((id) => pieces[id]);
  const scores = !omitted("scores");
  const recognized = [...new Set(result.detections?.map((d) => d.itemId))].flatMap((id) => (id && pieces[id]) || []);
  return (
    <div className="space-y-6">
      {(result.summary || (scores && result.overall !== null)) && (
        <div>
          {scores && result.overall !== null && <p className="type-heading text-heading">{t("outfits.critique.overall", { score: result.overall })}</p>}
          {result.summary && <p className="mt-1 max-w-prose">{result.summary}</p>}
        </div>
      )}
      {(first || !omitted("improvements")) && (
        <div className="space-y-2">
          <h3>{t(first ? "outfits.critique.best" : "outfits.critique.none")}</h3>
          {first ? <ChangeBlock main change={first} rating={rating} /> : <p>{t("outfits.critique.noneText")}</p>}
        </div>
      )}
      {next.length > 0 && <div className="space-y-4"><h3>{t("outfits.critique.next")}</h3>{next.map((c) => <ChangeBlock key={c.text} change={c} rating={rating} />)}</div>}
      {rest.length > 0 && <details className="border-y border-line"><summary className="min-h-11 py-2.5">{t("outfits.critique.more")}</summary><div className="space-y-4 pb-4 pt-1">{rest.map((c) => <ChangeBlock key={c.text} change={c} rating={rating} />)}</div></details>}
      {result.strengths.length > 0 && <div><h3>{t("outfits.critique.works")}</h3><ul className={list}>{result.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {look && look.every(Boolean) && (
        <div>
          <h3>{t("outfits.critique.alternative")}</h3>
          <p>{result.alternative!.reason}</p>
          <ul className="mt-3 flex flex-wrap gap-2 rounded-image bg-tile shadow-image p-3 text-on-tile">
            {look.map((p) => <li key={p.id} className="w-24 text-small"><span className="block h-28"><GarmentPicture piece={p} /></span><span className="line-clamp-2 hyphens-auto break-words text-center">{p.label}</span></li>)}
          </ul>
          <Link href={`/outfits/neu?teile=${look.map((p) => p.id).join(",")}`} className={buttonStyle({ className: "mt-3 w-full" })}>{t("outfits.critique.open")}</Link>
        </div>
      )}
      {result.shopping && <div><h3>{t("outfits.critique.shopping")}</h3><p>{result.shopping}</p></div>}
      <dl className="space-y-3">
        {CRITERIA.map((key) => {
          const criterion = result.criteria[key];
          return criterion && (
            <div key={key} className="grid grid-cols-[1fr_auto] gap-x-4">
              <dt>{t(`rating.criteria.${key}`)}</dt>{scores && <dd className="font-metadata text-small">{criterion.score === null ? t("outfits.critique.noScore") : t("outfits.critique.score", { score: criterion.score })}</dd>}
              <dd className="col-span-2 text-small text-muted">{criterion.note}</dd>
            </div>
          );
        })}
      </dl>
      {result.detections && result.detections.length > 0 && <WardrobeCheck canSearch={canSearch} owner={owner} ratingId={rating.id} detections={result.detections} pieces={pieces} items={items} />}
      {recognized.length > 0 && <WornCheck ratingId={rating.id} pieces={recognized} worn={rating.worn} today={today} />}
      {chat && <Link href={`/noise?beurteilung=${rating.id}`} className={buttonStyle({ className: "w-full" })}><AudioLines aria-hidden className="size-5" />{t("outfits.critique.ask")}</Link>}
      <details className="border-y border-line">
        <summary className="min-h-11 py-2.5">{t("outfits.critique.helpful")}</summary>
        <div className="pb-4 pt-1"><Feedback legend={t("outfits.critique.helpful")} reasons={ANSWER_REASONS} label={(id) => answerReasonLabel(t, id)} initial={rating.feedback} done={t("feedback.answerDone")} save={(o) => rateAnswerAction({ about: "rating", id: rating.id, ...o })} /></div>
      </details>
    </div>
  );
}

export function Critique({ chat, canSearch, owner, receiver, keepPhoto, ratings, items, today }: { /** "YYYY-MM-DD" on the clock of the person. */ today: string; /** A text model is set up. */ chat: boolean; canSearch: boolean; owner: string; receiver: string; keepPhoto: boolean; ratings: RatingView[]; items: WardrobeItem[] }) {
  const t = useT();
  const { monthDay } = useFormat();
  const occasions = [...OCCASION_IDS.map((value) => ({ value, label: occasionLabel(t, value) })), { value: "own" as const, label: t("outfits.critique.own") }];
  const router = useRouter();
  const [photo, setPhoto] = useState<{ file: Blob; url: string; key: string } | null>(null);
  const [occasion, setOccasion] = useState<OccasionId | "own" | null>(null);
  const [own, setOwn] = useState("");
  const [note, setNote] = useState("");
  const ready = occasion !== null && (occasion !== "own" || own.trim() !== "");
  const [state, setState] = useState<"idle" | "sending">("idle");
  const [error, setError] = useState<Said>("");
  const { ratingId: latest, photo: checked } = checkDraft.useDraft(owner);
  const running = useRef<AbortController | null>(null);
  const result = useRef<HTMLHeadingElement>(null);
  function pick(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (picked) void take(picked);
  }
  async function take(picked: File) {
    const file = await holdPhoto(picked).catch((problem: unknown) => setError(saidOf(problem, { key: "wardrobe.photo.notLoaded" })));
    if (!file) return;
    if (photo) URL.revokeObjectURL(photo.url);
    setPhoto({ file, url: URL.createObjectURL(file), key: crypto.randomUUID() });
    setError("");
  }
  useEffect(() => {
    const given = photoForRating.take();
    if (given) void take(given);
  });
  /** Puts cut-outs of unclear garments next to the candidates. The rating is there already; this only sharpens the questions. */
  async function compare(id: string, body: FormData) {
    const failed = await fetch(`/api/ratings/${id}/compare`, { method: "POST", body }).then((r) => !r.ok, () => true);
    if (!checkDraft.hasRating(id)) return;
    checkDraft.change({ busy: null, error: failed ? { key: "outfits.critique.compareFailed" } : "" });
    // A failed comparison changed nothing. Without a connection the refresh would fail as well and load the whole page again.
    if (!failed) router.refresh();
  }
  async function send() {
    if (!photo || !ready) return;
    setState("sending");
    setError("");
    const { signal } = (running.current = new AbortController());
    try {
      const body = new FormData();
      body.set("requestKey", photo.key);
      if (occasion === "own") body.set("ownOccasion", own);
      else body.set("occasion", occasion);
      body.set("note", note);
      body.set("keepPhoto", String(keepPhoto));
      body.set("photo", await shrinkPhoto(photo.file), "photo");
      const response = await fetch("/api/ratings", { method: "POST", body, signal }).catch(() => {
        if (signal.aborted) throw new Told({ key: "outfits.critique.aborted" });
        throw new Told({ key: "outfits.critique.offline" });
      });
      const answer = (await response.json().catch(() => ({}))) as { id?: string; unclear?: boolean; error?: string };
      if (!response.ok || !answer.id) throw new Told(answer.error ?? { key: "outfits.critique.failed" });
      checkDraft.discard();
      const picture = await checkDraft.open(photo.file).catch(() => null);
      checkDraft.change({ owner, ratingId: answer.id, photo: picture, busy: answer.unclear ? "scan" : null });
      if (answer.unclear) void compare(answer.id, body);
      URL.revokeObjectURL(photo.url);
      setPhoto(null);
      router.refresh();
      result.current?.focus();
    } catch (e) {
      setError(saidOf(e, { key: "outfits.critique.failed" }));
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
        {photo && <img src={photo.url} alt={t("products.scan.photo")} className="mx-auto max-h-96" />}
        <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: "w-full cursor-pointer has-focus-visible:focus-ring" })}>
          <Camera aria-hidden className="size-5" />{t(photo ? "products.scan.other" : "products.scan.choose")}
          <input type="file" accept="image/*" onChange={pick} className="sr-only" />
        </label>
        {photo && (
          <>
            <Choice legend={t("outfits.critique.what")} options={occasions} value={occasion} onChange={setOccasion} hint={t("outfits.critique.whatHint")} />
            {occasion === "own" && <Field label={t("outfits.critique.ownLabel")} hint={t("outfits.critique.ownHint")}><Input autoFocus maxLength={120} value={own} placeholder={t("outfits.critique.ownExample")} onChange={(e) => setOwn(e.target.value)} /></Field>}
            <Field label={t("outfits.critique.note")} hint={t("outfits.critique.noteHint")}><Area maxLength={300} value={note} placeholder={t("outfits.critique.noteExample")} onChange={(e) => setNote(e.target.value)} /></Field>
            <p className="text-small text-muted">
              {t.rich("outfits.critique.privacy", {
                receiver, keep: String(keepPhoto), strong: (text) => <strong className="font-medium text-ink">{text}</strong>, change: (text) => <Link href="/einstellungen#stil" className="link">{text}</Link>,
              })}
            </p>
            <Button look="primary" size="tall" className="w-full" disabled={!ready} busy={state === "sending"} onClick={send}>{t(state === "sending" ? "outfits.critique.sending" : "outfits.critique.send")}</Button>
            {state === "sending" && <Button look="plain" className="w-full" onClick={() => running.current?.abort()}>{t("common.cancel")}</Button>}
          </>
        )}
        <div aria-live="polite">{error && <Message tone="error">{say(t, error)}</Message>}</div>
      </div>
      <h2 ref={result} tabIndex={-1} className={current ? "outline-none" : "sr-only"}>{current ? t("outfits.critique.forOccasion", { occasion: current.occasion }) : t("outfits.critique.rating")}</h2>
      {current?.note && <p className="text-small text-muted">{current.note}</p>}
      {current && <Result today={today} rating={current} chat={chat} canSearch={canSearch} owner={owner} items={checked ? items : null} />}
      {older.length > 0 && (
        <section>
          <h2>{t("outfits.critique.older")}</h2>
          {older.map((r) => (
            <details key={r.id} className="border-b border-line">
              <summary className="min-h-11 py-3">{r.occasion}, {monthDay(r.date)}</summary>
              <div className="pb-6 pt-2">{r.note && <p className="mb-3 text-small text-muted">{r.note}</p>}<Result today={today} rating={r} chat={chat} canSearch={canSearch} owner={owner} items={null} /></div>
            </details>
          ))}
        </section>
      )}
    </div>
  );
}
