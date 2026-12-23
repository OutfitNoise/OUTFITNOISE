"use client";
import { Columns3 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { Button, Choice, cn, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { DEFAULT_APPEARANCE, sameAppearance, THEME_IDS, THEMES, type Appearance, type ThemeId } from "@/themes/registry";
import { useTheme } from "@/themes/theme-provider";
import { APPEARANCE_MODES } from "@/themes/types";
import { PREVIEW_SCREENS, type PreviewScreen } from "./preview-data";
import { ThemeCard } from "./theme-card";
import { ThemePreview } from "./theme-preview";

/**
 * Choosing a look. Every choice changes the whole page at once and saves nothing; only "Apply" does. Leaving in any other way brings the
 * saved look back. `next` is the page that follows during the first setup.
 */
export function ThemeStudio({ next }: { next?: string }) {
  const t = useT();
  const router = useRouter();
  const { committed, shown, preview, cancel, apply } = useTheme();
  const group = useId();
  const strip = useRef<HTMLDivElement>(null);
  const [ownMode, setOwnMode] = useState(false);
  const [screen, setScreen] = useState<PreviewScreen>("today");
  const [compare, setCompare] = useState(false);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [wanted, setWanted] = useState<Appearance>(committed);
  const changed = !sameAppearance(shown, committed);

  useEffect(() => cancel, [cancel]);
  // Only the row of cards moves, never the page.
  useEffect(() => {
    const [row, card] = [strip.current, strip.current?.querySelector<HTMLElement>(`[data-card="${shown.theme}"]`)];
    if (row && card) row.scrollTo({ left: card.offsetLeft - (row.clientWidth - card.clientWidth) / 2, behavior: "smooth" });
  }, [shown.theme]);

  const show = (appearance: Appearance) => { setState("idle"); preview(appearance); };
  // The mode a theme was made for, until the person says which one they want.
  const choose = (theme: ThemeId) => show({ theme, mode: ownMode ? shown.mode : THEMES[theme].defaultMode });
  async function save(appearance: Appearance) {
    setWanted(appearance);
    setState("saving");
    const ok = await apply(appearance);
    setState(ok ? "saved" : "failed");
    if (ok && next) router.push(next);
  }
  const undo = () => {
    // The button goes away with the choice, so the focus moves to the look that counts again.
    if (!next) strip.current?.querySelector<HTMLInputElement>(`input[value="${committed.theme}"]`)?.focus({ preventScroll: true });
    setOwnMode(false);
    setState("idle");
    cancel();
  };
  // In the settings there is nothing to decide before the first choice.
  const deciding = !!next || changed || state !== "idle";
  const busy = state === "saving";
  return (
    <>
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_26rem] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-6">
          <fieldset className="min-w-0">
            <legend className="mb-3 type-heading text-sub">{t("appearance.chooseTheme")}</legend>
            <div ref={strip} className="no-bar relative -mx-4 flex snap-x gap-4 overflow-x-auto px-4 py-2 md:-mx-6 md:px-6 lg:mx-0 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0 xl:grid-cols-3">
              {THEME_IDS.map((id) => <ThemeCard key={id} id={id} group={group} mode={ownMode ? shown.mode : THEMES[id].defaultMode} checked={shown.theme === id} onChoose={() => choose(id)} />)}
            </div>
          </fieldset>
          <Choice legend={t("appearance.modeLabel")} options={APPEARANCE_MODES.map((value) => ({ value, label: t(`appearance.mode.${value}`) }))} value={shown.mode} onChange={(mode) => { setOwnMode(true); show({ theme: shown.theme, mode }); }} />
          <div className="-ml-3 flex flex-wrap gap-x-2">
            <Button look="plain" size="small" aria-expanded={compare} onClick={() => setCompare(!compare)}><Columns3 aria-hidden className="size-5" />{t(compare ? "appearance.compareClose" : "appearance.compare")}</Button>
            {!next && <Button look="plain" size="small" disabled={busy || sameAppearance(shown, DEFAULT_APPEARANCE)} onClick={() => { setOwnMode(false); show(DEFAULT_APPEARANCE); }}>{t("appearance.reset")}</Button>}
          </div>
        </div>

        <section aria-label={t("appearance.preview")} className="mt-6 min-w-0 lg:sticky lg:top-6 lg:row-span-2 lg:mt-0">
          <div className="mb-3">
            <p className="type-heading text-sub">{t("appearance.previewOf", { theme: THEMES[shown.theme].name })}</p>
            <p className="text-small text-muted">{t("appearance.previewNote")}</p>
          </div>
          <Choice hideLegend legend={t("appearance.screen")} className="mb-3" options={PREVIEW_SCREENS.map((value) => ({ value, label: t(`appearance.screens.${value}`) }))} value={screen} onChange={setScreen} />
          <div data-preview className="mx-auto max-w-sm overflow-clip rounded-dialog border-2 border-line-strong bg-background shadow-lg"><ThemePreview screen={screen} onScreen={setScreen} /></div>
        </section>

        {/* Stays in reach while the cards and the preview scroll. */}
        <div className={cn("sticky z-20 -mx-4 mt-6 bg-background px-4 md:-mx-6 md:px-6 lg:bottom-0 lg:mx-0 lg:px-0", deciding && "border-t border-line py-3", next ? "bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]" : "bottom-[calc(var(--dock)+env(safe-area-inset-bottom))]")}>
          <div aria-live="polite">
            {state === "saved" && <Message tone="ok" className="mb-2">{t("appearance.saveSuccess", { theme: THEMES[committed.theme].name })}</Message>}
            {state === "failed" && <Message tone="error" className="mb-2">{t("appearance.saveError")} <button type="button" className="link min-h-6" onClick={() => void save(wanted)}>{t("common.tryAgain")}</button></Message>}
          </div>
          {deciding && <div className="flex flex-wrap gap-2">
            <Button look="primary" size="tall" className="grow" busy={busy} disabled={busy || (!next && !changed)} onClick={() => void save(shown)}>{t("appearance.apply")}</Button>
            {next ? (
              <div className="flex w-full justify-between gap-2 lg:w-auto">
                <Button look="plain" disabled={busy} onClick={() => void save(DEFAULT_APPEARANCE)}>{t("appearance.continueDefault")}</Button>
                {changed && <Button look="plain" disabled={busy} onClick={undo}>{t("appearance.restorePrevious")}</Button>}
              </div>
            ) : <Button size="tall" disabled={busy || !changed} onClick={undo}>{t("appearance.cancel")}</Button>}
          </div>}
        </div>
      </div>
      {compare && (
        <section aria-label={t("appearance.compareTitle")} className="mt-8">
          <h2>{t("appearance.compareTitle")}</h2>
          <p className="mt-1 text-small text-muted">{t("appearance.compareNote")}</p>
          <ul tabIndex={0} aria-label={t("appearance.compareTitle")} className="-mx-4 mt-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-3 md:-mx-6 md:scroll-px-6 md:px-6 lg:mx-0 lg:scroll-px-0 lg:px-0">
            {THEME_IDS.map((id) => (
              <li key={id} className="w-80 shrink-0 snap-start">
                <p className="mb-2 type-heading text-sub">{THEMES[id].name}</p>
                <div inert data-theme={id} data-mode={ownMode ? shown.mode : THEMES[id].defaultMode} className="overflow-clip rounded-dialog border border-line-strong"><ThemePreview screen={screen} onScreen={setScreen} /></div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
