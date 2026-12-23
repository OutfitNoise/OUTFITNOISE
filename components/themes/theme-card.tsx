"use client";
import { Check } from "lucide-react";
import { useT } from "@/i18n/client";
import { THEMES, type ThemeId } from "@/themes/registry";
import type { AppearanceMode } from "@/themes/types";

/** One theme, drawn in its own look whatever the page wears. The radio button covers the card, so arrow keys, Space and screen readers just work. */
export function ThemeCard({ id, mode, group, checked, onChoose }: { id: ThemeId; mode: AppearanceMode; group: string; checked: boolean; onChoose: () => void }) {
  const t = useT();
  const theme = THEMES[id];
  const hint = `${group}-${id}`;
  return (
    <div data-card={id} className="relative w-44 shrink-0 snap-center rounded-card outline-offset-3 outline-primary has-checked:outline-3 has-focus-visible:focus-ring lg:w-auto">
      <input type="radio" name={group} value={id} checked={checked} onChange={onChoose} aria-label={theme.name} aria-describedby={hint} className="absolute inset-0 z-10 size-full cursor-pointer opacity-0" />
      <div data-theme={id} data-mode={mode} className="flex h-full flex-col gap-2 rounded-card border border-line-strong p-3">
        <div className="flex min-h-7 items-center justify-between gap-2">
          <span className="type-display text-sub">{theme.name}</span>
          {checked && <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-quick bg-primary text-on-primary"><Check className="size-4" /></span>}
        </div>
        <div aria-hidden className="rounded-card border border-line bg-surface p-2.5 shadow-card">
          <div className="flex items-center gap-2"><span className="type-display text-heading">{t("appearance.letters")}</span><span className="min-w-0 truncate text-small text-muted">{t("appearance.sample")}</span></div>
          <div className="mt-2 flex items-center gap-2"><span className="rounded-button bg-primary px-2.5 py-1 type-button text-meta text-on-primary shadow-button">{t("appearance.demo.wear")}</span><span className="h-6 flex-1 rounded-input border border-control" /></div>
        </div>
        <div aria-hidden className="flex gap-1.5">{["bg-background", "bg-hover", "bg-tile", "bg-primary", "bg-ink"].map((color) => <span key={color} className={`h-4 flex-1 rounded-badge border border-line-strong ${color}`} />)}</div>
        <div id={hint} className="text-small">
          <p className="font-medium">{t(`themes.${id}.subtitle`)}</p>
          <p className="mt-0.5 text-muted">{t(`themes.${id}.description`)}</p>
          <p className="meta mt-1.5 text-muted">{t("appearance.recommended", { mode: t(`appearance.mode.${theme.defaultMode}`) })}</p>
        </div>
      </div>
    </div>
  );
}
