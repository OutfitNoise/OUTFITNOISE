"use client";
import { AudioLines, CalendarCheck, Camera, Heart, Images, Layers, Plus, Shirt, UserRound, type LucideIcon } from "lucide-react";
import { useRef, useState } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { GarmentCard } from "@/components/garment-card";
import { GarmentPicture } from "@/components/garment-picture";
import { Collage, MiniCollage } from "@/components/today/collage";
import { Button, Choice, cn, Field, IconButton, Input, Sheet, Toggle } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import { DEMO, DEMO_LOOKS, PREVIEW_SCREENS, type DemoId, type PreviewScreen } from "./preview-data";

const SCORES = [["fit", 8], ["color", 9], ["shoes", 7]] as const;
const TABS: readonly [PreviewScreen, "today" | "closet" | "outfits" | "noise", LucideIcon][] = [["today", "today", CalendarCheck], ["closet", "closet", Shirt], ["rating", "outfits", Layers], ["noise", "noise", AudioLines]];
const SWIPE = 48;

/**
 * The app in small, made of its real parts and of sample garments. Everything happens in this component: no request, no saved data, and
 * leaving the page forgets it. It takes the theme of the page, or of a `data-theme` around it in the comparison.
 */
export function ThemePreview({ screen, onScreen }: { screen: PreviewScreen; onScreen: (screen: PreviewScreen) => void }) {
  const t = useT();
  const format = useFormat();
  const [look, setLook] = useState(0);
  const [favorites, setFavorites] = useState<ReadonlySet<DemoId>>(new Set(["tee"]));
  const [open, setOpen] = useState<DemoId | "add" | null>(null);
  const [asked, setAsked] = useState(false);
  const [mood, setMood] = useState<"calm" | "bold">("calm");
  const [keep, setKeep] = useState(true);
  const from = useRef<{ x: number; y: number } | null>(null);
  const pieces = DEMO.map((piece) => ({ ...piece, label: t(`appearance.demo.pieces.${piece.id}`) }));
  const lookOf = (index: number) => DEMO_LOOKS[index].map((id) => pieces.find((p) => p.id === id)!);
  const go = (step: number) => setLook((now) => (now + step + DEMO_LOOKS.length) % DEMO_LOOKS.length);
  const favorite = (id: DemoId) => setFavorites((before) => { const next = new Set(before); if (!next.delete(id)) next.add(id); return next; });
  const shown = pieces.find((p) => p.id === open);

  const screens: Record<PreviewScreen, () => React.ReactNode> = {
    today: () => (
      <>
        <p className="ornament type-display text-heading">{t("navigation.today")}</p>
        <p className="mt-1 text-small text-secondary">{t("appearance.demo.weather", { degrees: format.degrees(12) })}</p>
        <Collage className="mt-3 h-64" pieces={lookOf(look)} outerOff={false} pinnedId={null} selectedId={null} onPick={(p) => setOpen(p.id as DemoId)} onSwipe={go} />
        <div role="group" aria-label={t("appearance.demo.looks")} className="mt-3 grid grid-cols-3 gap-2">
          {DEMO_LOOKS.map((_, i) => (
            <button key={i} type="button" aria-pressed={i === look} aria-label={t("appearance.demo.look", { number: i + 1 })} onClick={() => setLook(i)} className={cn("rounded-image bg-tile p-1.5 shadow-image", i === look && "ring-3 ring-primary")}>
              <MiniCollage pieces={lookOf(i)} className="mx-auto h-14 w-13" />
            </button>
          ))}
        </div>
        <div className="mt-4 flex gap-2"><Button className="min-w-0 flex-1" onClick={() => go(1)}>{t("appearance.demo.other")}</Button><Button look="primary" className="min-w-0 flex-1" onClick={() => setOpen("add")}>{t("appearance.demo.wear")}</Button></div>
      </>
    ),
    closet: () => (
      <>
        <p className="ornament type-display text-heading">{t("navigation.closet")}</p>
        <p className="meta mt-1 text-muted">{t("appearance.demo.count", { count: pieces.length })}</p>
        <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-4">
          {pieces.map((piece) => (
            <li key={piece.id} className="relative">
              <button type="button" onClick={() => setOpen(piece.id)} className="block w-full text-left active:opacity-60"><GarmentCard piece={piece} name={piece.label} note={t(`appearance.demo.worn.${piece.id}`)} /></button>
              <button type="button" aria-pressed={favorites.has(piece.id)} aria-label={t("appearance.demo.favorite", { name: piece.label })} onClick={() => favorite(piece.id)} className="absolute end-0 top-0 grid size-11 place-items-center text-on-tile">
                <Heart aria-hidden className={cn("size-5", favorites.has(piece.id) && "fill-current")} />
              </button>
            </li>
          ))}
        </ul>
      </>
    ),
    rating: () => (
      <>
        <p className="type-heading text-heading">{t("appearance.demo.score", { score: 8 })}</p>
        <p className="mt-1 text-secondary">{t("appearance.demo.summary")}</p>
        <div data-tile className="mt-3 rounded-image bg-tile p-3 shadow-image"><MiniCollage pieces={lookOf(1)} className="mx-auto h-40 w-36" /></div>
        <dl className="mt-4 space-y-3">
          {SCORES.map(([key, score]) => (
            <div key={key}>
              <div className="flex justify-between gap-4"><dt>{t(`rating.criteria.${key}`)}</dt><dd className="font-metadata text-small">{score}/10</dd></div>
              <div aria-hidden className="mt-1.5 h-1.5 overflow-clip rounded-badge bg-active"><div className="h-full rounded-badge bg-primary" style={{ width: `${score * 10}%` }} /></div>
            </div>
          ))}
        </dl>
        <Button className="mt-4 w-full" onClick={() => onScreen("noise")}><AudioLines aria-hidden className="size-5" />{t("appearance.demo.ask")}</Button>
      </>
    ),
    noise: () => (
      <>
        <p className="ornament type-display text-heading">{t("navigation.noise")}</p>
        <div className="mt-4 space-y-4">
          <p className="ms-auto w-fit max-w-[85%] rounded-card bg-raised px-4 py-2.5">{t("appearance.demo.question")}</p>
          <p>{t("appearance.demo.answer")}</p>
          <div className="overflow-clip rounded-card border border-line bg-card shadow-card">
            <div className="bg-tile p-3"><MiniCollage pieces={lookOf(2)} className="mx-auto h-36 w-32" /></div>
            <div className="p-3"><p className="type-heading text-sub">{t("appearance.demo.lookName")}</p><p className="mt-1 text-small text-secondary">{t("appearance.demo.lookWhy")}</p></div>
          </div>
          {asked && <><p className="ms-auto w-fit max-w-[85%] rounded-card bg-raised px-4 py-2.5">{t("appearance.demo.bolder")}</p><p role="status">{t("appearance.demo.sample")}</p></>}
          {!asked && <Button size="small" onClick={() => setAsked(true)}>{t("appearance.demo.bolder")}</Button>}
        </div>
      </>
    ),
    profile: () => (
      <>
        <div className="flex items-center gap-3">
          <span aria-hidden className="grid size-14 place-items-center rounded-avatar bg-active type-name text-sub">{t("appearance.demo.person").charAt(0)}</span>
          <div><p className="type-heading text-sub">{t("appearance.demo.person")}</p><p className="meta text-muted">{t("appearance.demo.count", { count: pieces.length })}</p></div>
        </div>
        <div className="mt-5 space-y-5">
          <Field label={t("appearance.demo.name")}><Input defaultValue={t("appearance.demo.person")} autoComplete="off" /></Field>
          <Choice legend={t("appearance.demo.mood")} options={(["calm", "bold"] as const).map((value) => ({ value, label: t(`appearance.demo.moods.${value}`) }))} value={mood} onChange={setMood} />
          <Toggle label={t("appearance.demo.remember")} hint={t("appearance.demo.rememberHint")} checked={keep} onChange={setKeep} />
        </div>
      </>
    ),
  };
  return (
    <div className="flex h-[38rem] max-h-[80dvh] w-full flex-col">
      <header className="flex h-13 shrink-0 items-center justify-between border-b border-line ps-4 pe-1">
        <BrandLogo decorative variant="horizontal" className="text-[length:16px]" />
        <IconButton label={t("appearance.screens.profile")} aria-pressed={screen === "profile"} onClick={() => onScreen("profile")}><UserRound aria-hidden className="size-5" /></IconButton>
      </header>
      <div
        key={screen} className="min-h-0 flex-1 [touch-action:pan-y] overflow-y-auto p-4"
        onPointerDown={(e) => { from.current = (e.target as Element).closest("[data-tile], input") || e.pointerType === "mouse" ? null : { x: e.clientX, y: e.clientY }; }}
        onPointerUp={(e) => {
          const start = from.current;
          from.current = null;
          if (!start) return;
          const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
          if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(dy) * 1.5) return;
          const next = PREVIEW_SCREENS[PREVIEW_SCREENS.indexOf(screen) + (dx < 0 ? 1 : -1)];
          if (next) onScreen(next);
        }}
      >{screens[screen]()}</div>
      <ul className="flex shrink-0 items-center border-t border-nav-line bg-nav shadow-navigation">
        {[TABS[0], TABS[1], null, TABS[2], TABS[3]].map((tab) => {
          if (!tab) return <li key="add" className="flex flex-1 justify-center"><button type="button" aria-label={t("appearance.demo.quick")} onClick={() => setOpen("add")} className="grid size-12 place-items-center rounded-quick bg-quick text-on-quick shadow-quick hover:bg-primary-hover active:scale-(--motion-press-scale)"><Plus aria-hidden className="size-6 stroke-heavy" /></button></li>;
          const [target, name, Icon] = tab;
          const on = target === screen;
          return (
            <li key={target} className="min-w-0 flex-1">
              <button type="button" aria-pressed={on} onClick={() => onScreen(target)} className={cn("relative flex h-16 w-full flex-col items-center justify-center gap-1 text-meta font-medium", on ? "text-on-nav-active" : "text-nav-muted hover:text-ink")}>
                <span aria-hidden className={cn("absolute inset-x-0 top-0 h-0.5", on && "bg-nav-marker")} />
                <span aria-hidden className={cn("-my-1 rounded-button px-3 py-1", on && "bg-nav-active")}><Icon className={cn("size-5", on ? "stroke-strong" : "stroke-rest")} /></span>
                <span className="max-w-full truncate">{t(`navigation.${name}`)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <Sheet open={open === "add"} onOpenChange={(on) => setOpen(on ? "add" : null)} title={t("appearance.demo.quick")} description={t("appearance.demo.sample")}>
        <div className="grid grid-cols-2 gap-3">
          <Button size="tall" look="primary" onClick={() => setOpen(null)}><Camera aria-hidden className="size-5" />{t("appearance.demo.camera")}</Button>
          <Button size="tall" onClick={() => setOpen(null)}><Images aria-hidden className="size-5" />{t("appearance.demo.gallery")}</Button>
        </div>
      </Sheet>
      <Sheet open={!!shown} onOpenChange={() => setOpen(null)} title={shown?.label ?? ""} description={t("appearance.demo.sample")}>
        {shown && <div data-tile className="h-64 rounded-image bg-tile p-4 shadow-image"><GarmentPicture piece={shown} align="center" eager /></div>}
      </Sheet>
    </div>
  );
}
