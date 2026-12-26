"use client";
import { Tabs } from "radix-ui";
import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/components/ui";
import { setAddress, useHash } from "@/components/use-query";
import { useT } from "@/i18n/client";

const TABS = ["allgemein", "alltag", "ki", "konto"] as const;
export type SettingsTab = (typeof TABS)[number];
const LABEL = { allgemein: "settings.tabs.general", alltag: "settings.tabs.everyday", ki: "settings.tabs.ai", konto: "settings.tabs.account" } as const;
/** Sections that links from other pages lead to. */
const HOME: Record<string, SettingsTab> = { erscheinungsbild: "allgemein", sprache: "allgemein", profil: "alltag", ort: "alltag", stil: "alltag" };

/** The address says which tab is open, so links and reloading keep it. All tabs stay in the page: unsaved input survives a look elsewhere. */
export function SettingsTabs({ panels }: { panels: Record<SettingsTab, ReactNode> }) {
  const t = useT();
  const hash = useHash().slice(1);
  const tab = TABS.find((name) => name === hash) ?? HOME[hash] ?? "allgemein";
  const list = useRef<HTMLDivElement>(null);
  // On a narrow screen the open tab can lie outside the row.
  useEffect(() => {
    const [row, open] = [list.current, list.current?.querySelector<HTMLElement>("[data-state=active]")];
    if (row && open) row.scrollLeft = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
  }, [tab]);
  // The browser cannot jump to a section while its tab is still closed.
  useEffect(() => { if (HOME[hash]) document.getElementById(hash)?.scrollIntoView(); }, [hash]);
  return (
    <Tabs.Root value={tab} onValueChange={(next) => setAddress("replace", `#${next}`)}>
      <Tabs.List ref={list} aria-label={t("settings.tabs.label")} className="no-bar relative -mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 md:mx-0 md:px-0">
        {TABS.map((name) => (
          <Tabs.Trigger
            key={name} value={name}
            className={cn("min-h-12 min-w-11 shrink-0 border-b-2 px-3 type-navigation -outline-offset-2 hover:bg-hover hover:text-ink", name === tab ? "border-primary text-ink" : "border-transparent text-secondary")}
          >{t(LABEL[name])}</Tabs.Trigger>
        ))}
      </Tabs.List>
      {TABS.map((name) => <Tabs.Content key={name} value={name} forceMount hidden={name !== tab} tabIndex={-1} className="space-y-14 pt-8 outline-none">{panels[name]}</Tabs.Content>)}
    </Tabs.Root>
  );
}
