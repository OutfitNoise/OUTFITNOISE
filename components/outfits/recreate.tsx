"use client";
import { CalendarHeart, Check, CircleDashed, EqualApproximately, ImageUp, Layers, Plus, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type ChangeEvent } from "react";
import { planLookAction, saveOutfitAction } from "@/app/actions/day";
import { GarmentPicture } from "@/components/garment-picture";
import { MiniCollage } from "@/components/today/collage";
import { Button, buttonStyle, cn, Field, Input, Message, Sheet } from "@/components/ui";
import type { Picture } from "@/components/wardrobe/outfit-draft";
import { ProductSearch } from "@/components/wardrobe/product-search";
import { PictureChoice } from "@/components/wardrobe/shop-product";
import { useT } from "@/i18n/client";
import { say } from "@/i18n/said";
import type { Verdict } from "@/lib/domain/recreate";
import { shopUrl } from "@/lib/domain/shop-url";
import type { RecreatedLine, RecreatedView } from "@/lib/server/recreate";
import { recreation, useRecreation } from "./recreation";

const SIGNS: Record<Verdict, LucideIcon> = { close: Check, similar: EqualApproximately, missing: CircleDashed, added: Plus };

function LineRow({ line: { name, verdict, note, piece, away }, onSearch }: { line: RecreatedLine; onSearch?: (words: string) => void }) {
  const t = useT();
  const Sign = SIGNS[verdict];
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-2 py-3">
      <span className="h-24 w-20 shrink-0 rounded-image bg-tile p-1.5 shadow-image">
        {piece ? <GarmentPicture piece={piece} /> : <span className="grid size-full place-items-center text-on-tile"><CircleDashed aria-hidden className="size-6" /></span>}
      </span>
      <div className="min-w-0 grow basis-36 hyphens-auto wrap-anywhere">
        <p className="meta flex items-center gap-1.5 text-muted"><Sign aria-hidden className="size-4 shrink-0" />{t(`outfits.recreate.verdict.${verdict}`)}</p>
        <p className="type-name text-action">{piece ? [piece.brand, piece.label].filter(Boolean).join(" ") : name}</p>
        <p className="text-small text-secondary">{!piece ? t("outfits.recreate.noPiece") : name ? t("outfits.recreate.standsFor", { name }) : t("outfits.recreate.notShown")}</p>
        {note && <p className="text-small text-muted">{note}</p>}
        {away && <p className="text-small text-secondary">{away}</p>}
        {!piece && name && onSearch && <Button size="small" className="mt-2" onClick={() => onSearch(name)}>{t("outfits.recreate.search")}<span className="sr-only">: {name}</span></Button>}
      </div>
    </li>
  );
}

function Look({ look, photo, canSearch }: { look: RecreatedView; photo: Picture; canSearch: boolean }) {
  const t = useT();
  const router = useRouter();
  const [wanted, setWanted] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, run] = useTransition();
  const pieces = look.lines.flatMap(({ piece }) => piece ?? []);
  const ids = pieces.map(({ id }) => id);
  const free = look.lines.every(({ away }) => !away);
  const act = (work: () => Promise<{ ok: true } | { ok: false; text: string }>, done: () => void) => run(async () => {
    setNote(null);
    const result = await work().catch(() => ({ ok: false as const, text: t("common.offline.server") }));
    if (result.ok) done(); else setNote({ tone: "error", text: result.text });
  });
  return (
    <div className="gap-10 lg:grid lg:grid-cols-2">
      <div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(8rem,100%),1fr))] gap-3">
          <figure>
            <img src={photo.url} alt={t("outfits.recreate.picture")} className="h-64 w-full rounded-image bg-tile object-contain p-2 shadow-image lg:h-96" />
            <figcaption className="meta mt-1.5 text-muted">{t("outfits.recreate.inPicture")}</figcaption>
          </figure>
          <figure>
            <div className="h-64 rounded-image bg-tile p-3 shadow-image lg:h-96"><MiniCollage pieces={pieces} className="size-full" /></div>
            <figcaption className="meta mt-1.5 text-muted">{t("outfits.recreate.yours")}</figcaption>
          </figure>
        </div>
        <div className="hyphens-auto wrap-anywhere">
          <p className="meta mt-5 text-muted">{t(`outfits.recreate.closeness.${look.closeness}`)}</p>
          <h3 className="text-sub">{look.title}</h3>
          <p className="mt-1 max-w-prose">{look.reason}</p>
        </div>
        {!look.whole && <p className="mt-3 text-small text-secondary">{t("outfits.recreate.unfinished")}</p>}
        <div className="mt-4 flex flex-wrap gap-3">
          {look.whole && free && <Button look="primary" size="tall" className="grow" disabled={busy} onClick={() => act(() => planLookAction(ids), () => router.push("/"))}>{t("outfits.builder.today")}</Button>}
          {look.whole && <Button size="tall" disabled={busy} onClick={() => act(() => saveOutfitAction(ids, look.title, "suggestion"), () => setNote({ tone: "ok", text: t("outfits.recreate.saved") }))}>{t("outfits.builder.save")}</Button>}
          <Link href={`/outfits/neu?teile=${ids.join()}`} className={buttonStyle({ size: "tall" })}><Layers aria-hidden className="size-5" />{t("outfits.recreate.open")}</Link>
          {look.whole && <Link href={`/termine?teile=${ids.join()}`} className={buttonStyle({ look: "plain", size: "tall" })}><CalendarHeart aria-hidden className="size-5" />{t("outfits.builder.event")}</Link>}
        </div>
        <div aria-live="polite">{note && <Message tone={note.tone} className="mt-3">{note.text}</Message>}</div>
      </div>
      <div className="mt-8 lg:mt-0">
        <h3>{t("outfits.recreate.pieces")}</h3>
        <ul className="mt-2 divide-y divide-line">{look.lines.map((line, i) => <LineRow key={i} line={line} onSearch={canSearch ? setWanted : undefined} />)}</ul>
      </div>
      <Sheet open={wanted !== null} onOpenChange={(open) => !open && setWanted(null)} title={t("outfits.recreate.search")} description={t("outfits.recreate.searchText")}>
        {wanted !== null && <ProductSearch key={wanted} words={wanted} />}
      </Sheet>
    </div>
  );
}

/** The look of a picture, rebuilt from own pieces. */
export function Recreate({ owner, receiver, withPictures, canSearch }: { owner: string; /** Host of the AI provider. */ receiver: string; /** Pictures of the pieces go along, because the person allowed it. */ withPictures: boolean; canSearch: boolean }) {
  const t = useT();
  const { photo, pictures, busy, looks, picked, error } = useRecreation(owner);
  const [link, setLink] = useState("");
  const url = shopUrl(link);
  const look = looks[picked];
  const arrived = looks.length > 0;
  const heading = useRef<HTMLHeadingElement>(null);
  // The button that was pressed is gone by then.
  useEffect(() => { if (arrived) heading.current?.focus(); }, [arrived]);

  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void recreation.choose(owner, file);
  }
  const chooser = (
    <div className="max-w-xl space-y-5">
      <label className={buttonStyle({ look: photo ? "quiet" : "primary", size: "tall", className: cn("relative w-full cursor-pointer has-focus-visible:focus-ring", busy && "pointer-events-none opacity-45") })}>
        <ImageUp aria-hidden className="size-5" />{t(photo ? "outfits.recreate.other" : "outfits.recreate.choose")}
        <input type="file" accept="image/*" onChange={choose} disabled={busy !== null} className="sr-only" data-testid="look-picture" />
      </label>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (url && !busy) void recreation.fromLink(owner, url).then(() => setLink("")); }}>
        <Field label={t("outfits.recreate.link")} hint={t(link.trim() && !url ? "outfits.recreate.linkInvalid" : "outfits.recreate.linkHint")}>
          <Input type="text" inputMode="url" autoCapitalize="none" autoCorrect="off" maxLength={2000} value={link} placeholder={t("outfits.recreate.linkExample")} disabled={busy !== null} onChange={(e) => setLink(e.target.value)} />
        </Field>
        <Button type="submit" className="w-full" busy={busy === "open"} disabled={!url || busy !== null}>{t("outfits.recreate.linkRead")}</Button>
      </form>
    </div>
  );
  const waiting = busy === "send" && (
    <div className="max-w-xl">
      <p className="text-small text-muted">{t(arrived ? "outfits.recreate.more" : "outfits.recreate.takes")}</p>
      <Button look="plain" className="mt-2 w-full" onClick={recreation.cancel}>{t("common.cancel")}</Button>
    </div>
  );
  return (
    <div className="mt-5 space-y-8">
      {photo && look ? (
        <section className="space-y-5">
          <h2 ref={heading} tabIndex={-1} className="outline-none">{t("outfits.recreate.result")}</h2>
          {looks.length > 1 && (
            <div role="group" aria-label={t("outfits.recreate.result")} className="flex flex-wrap gap-2">
              {looks.map(({ closeness }, i) => (
                <Button key={i} size="small" aria-pressed={i === picked} onClick={() => recreation.pick(i)}>{i + 1}<span className="sr-only">: </span><span>{t(`outfits.recreate.closeness.${closeness}`)}</span></Button>
              ))}
            </div>
          )}
          <Look key={picked} look={look} photo={photo} canSearch={canSearch} />
        </section>
      ) : photo && (
        <div className="max-w-xl space-y-5">
          {pictures.length > 1
            ? <PictureChoice legend={t("products.whichPicture")} pictures={pictures.map((picture, i) => ({ picture, label: t("products.shopPictureNo", { number: i + 1 }) }))} value={photo} onChange={recreation.take} />
            : <img src={photo.url} alt={t("outfits.recreate.picture")} className="mx-auto max-h-96 rounded-image" />}
          <p className="text-small text-muted">{t.rich("outfits.recreate.privacy", { receiver, pictures: String(withPictures), strong: (text) => <strong className="font-medium text-ink">{text}</strong> })}</p>
          <Button look="primary" size="tall" className="w-full" busy={busy === "send"} disabled={busy !== null} onClick={() => void recreation.send()}>{t(busy === "send" ? "outfits.recreate.sending" : "outfits.recreate.send")}</Button>
        </div>
      )}
      <div aria-live="polite" className="space-y-3 empty:hidden">{waiting}{error && <Message tone="error" className="max-w-xl">{say(t, error)}</Message>}</div>
      {busy !== "send" && chooser}
    </div>
  );
}
