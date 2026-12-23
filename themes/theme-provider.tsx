"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { applyAppearanceAction } from "@/app/actions/settings";
import { readAppearance, sameAppearance, THEME_CACHE, writeAppearance, type Appearance } from "./registry";

type Theme = {
  /** What is saved with the account. */ committed: Appearance;
  /** What the page shows right now. */ shown: Appearance;
  /** Shows a look without saving it. */ preview: (appearance: Appearance) => void;
  /** Back to the saved look. */ cancel: () => void;
  /** Saves a look. The saved one stays when that fails, and the preview too, so that nothing has to be chosen again. */ apply: (appearance: Appearance) => Promise<boolean>;
};
const ThemeContext = createContext<Theme | null>(null);
const CHANNEL = "outfitnoise-theme";

/** Browsers tint their bar with this. The colour is read from the page, so it always fits the theme and the mode of the device. */
function tintBrowser() {
  const color = getComputedStyle(document.body).backgroundColor;
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => { meta.content = color; });
}

/**
 * Two attributes on <html> are the whole switch, everything visible follows from CSS. So nothing below renders again, and forms,
 * uploads and the scroll position stay. The server writes the same attributes into the first byte.
 */
export function ThemeProvider({ saved, children }: { saved: Appearance; children: ReactNode }) {
  const [committed, setCommitted] = useState(saved);
  const [preview, setPreview] = useState<Appearance | null>(null);
  // The server has the last word: another account, another device.
  const [known, setKnown] = useState(saved);
  if (!sameAppearance(known, saved)) { setKnown(saved); setCommitted(saved); }
  const shown = preview ?? committed;
  const { theme, mode } = shown;
  const first = useRef(true);
  const channel = useRef<BroadcastChannel>(undefined);

  useEffect(() => {
    const root = document.documentElement;
    const write = () => {
      root.dataset.switching = ""; // or every button would start its own change of colour on top
      root.dataset.theme = theme;
      root.dataset.mode = mode;
      void root.offsetHeight;
      delete root.dataset.switching;
      tintBrowser();
    };
    const same = root.dataset.theme === theme && root.dataset.mode === mode;
    const still = first.current || same || !document.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    first.current = false;
    if (still) { write(); return; }
    // One soft change of the whole picture instead of one per element. A quick next choice ends it, and the newest one wins.
    let current = true;
    const change = document.startViewTransition(() => { if (current) write(); });
    change.ready.catch(() => {});
    change.finished.catch(() => {});
    return () => { current = false; change.skipTransition(); };
  }, [theme, mode]);

  useEffect(() => {
    if ("caches" in window) caches.open(THEME_CACHE).then((cache) => cache.put("/theme", new Response(writeAppearance(committed)))).catch(() => {});
  }, [committed]);

  useEffect(() => {
    const device = window.matchMedia("(prefers-color-scheme: dark)");
    device.addEventListener("change", tintBrowser);
    const tabs = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL) : undefined;
    channel.current = tabs;
    // Another tab of this browser saved a look. A preview that is open here stays until it is decided.
    tabs?.addEventListener("message", (event) => { const next = readAppearance(event.data); if (next) setCommitted(next); });
    return () => { device.removeEventListener("change", tintBrowser); tabs?.close(); };
  }, []);

  const cancel = useCallback(() => setPreview(null), []);
  const apply = useCallback(async (next: Appearance) => {
    const { ok } = await applyAppearanceAction(next.theme, next.mode).catch(() => ({ ok: false }));
    if (!ok) return false;
    // At once, so that nobody who leaves the page right after it still sees a preview to undo.
    flushSync(() => { setCommitted(next); setPreview(null); });
    channel.current?.postMessage(writeAppearance(next));
    return true;
  }, []);
  const value = useMemo(() => ({ committed, shown, preview: setPreview, cancel, apply }), [committed, shown, cancel, apply]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): Theme {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error("useTheme needs the ThemeProvider of app/layout.tsx");
  return theme;
}
