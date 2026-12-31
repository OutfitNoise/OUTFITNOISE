"use client";
import { Palette, X } from "lucide-react";
import { useState } from "react";
import { ActionRow } from "@/components/action-row";
import { IconButton } from "@/components/ui";
import { useT } from "@/i18n/client";
import { useTheme } from "@/themes/theme-provider";

/** For people who were here before the themes. Closing it is an answer too: the look stays, and the hint never comes back. */
export function ThemeHint() {
  const t = useT();
  const { committed, apply } = useTheme();
  const [closed, setClosed] = useState(false);
  if (closed) return null;
  return (
    <div className="flex flex-wrap items-center border-t border-line">
      <div className="min-w-0 flex-1 basis-48"><ActionRow href="/einstellungen/erscheinungsbild" Icon={Palette} title={t("today.themes.title")} text={t("today.themes.text")} /></div>
      <IconButton className="ml-auto" label={t("today.themes.close")} onClick={() => { setClosed(true); void apply(committed).then((ok) => setClosed(ok)); }}><X aria-hidden className="size-5" /></IconButton>
    </div>
  );
}
