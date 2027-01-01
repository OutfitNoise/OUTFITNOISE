"use client";
import { ArrowUpRight, AudioLines, BookOpen, CalendarCheck, ChartNoAxesColumn, Layers, Plus, Settings, Shirt, type LucideIcon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type MouseEvent } from "react";
import { openAddSheet } from "@/components/add-sheet";
import { BrandLogo } from "@/components/brand-logo";
import { cn } from "@/components/ui";
import { useQuery } from "@/components/use-query";
import { useT } from "@/i18n/client";
import { docsUrl } from "@/lib/docs";

const TABS = [
  { href: "/", name: "today", Icon: CalendarCheck },
  { href: "/schrank", name: "closet", Icon: Shirt },
  { href: "/outfits", name: "outfits", Icon: Layers },
  { href: "/noise", name: "noise", Icon: AudioLines },
] as const;
const tabOf = (path: string) => (path === "/outfits/kritik" ? "/noise" : path === "/" || path === "/woche" || path === "/spaeter" || path === "/termine" || path.startsWith("/reisen") ? "/" : (TABS.find((tab) => tab.href !== "/" && path.startsWith(tab.href))?.href ?? null));

/** The marker answers the tap at once, also while the server still prepares the page. */
function Marker({ on }: { on: boolean }) {
  const { pending } = useLinkStatus();
  return <span aria-hidden className={cn("absolute inset-x-0 top-0 h-0.5 lg:inset-y-0 lg:left-0 lg:right-auto lg:h-auto lg:w-0.75", on ? "bg-nav-marker" : pending ? "bg-control" : "bg-transparent")} />;
}

export function Nav({ userName }: { userName: string }) {
  const t = useT();
  const path = usePathname();
  const adding = useQuery().get("neu") === "1";
  const current = tabOf(path);
  // Every tab keeps its place. Back and forward stay with the browser.
  const places = useRef(new Map<string, number>());
  const restore = useRef<number | null>(null);
  useEffect(() => {
    if (restore.current !== null) window.scrollTo(0, restore.current);
    restore.current = null;
  }, [path]);

  function visit(event: MouseEvent, href: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    if (path === href) {
      if (href === "/" && window.location.search) return;
      event.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (current === path) places.current.set(path, window.scrollY);
    restore.current = current === href ? 0 : (places.current.get(href) ?? 0);
  }
  // Five parts share the width of the phone, so with very large text, words and signs stop growing here before they overlap.
  const tab = ({ href, name, Icon }: (typeof TABS)[number]) => (
    <li key={href} className="min-w-0 flex-1 lg:flex-none">
      <Link
        href={href} scroll={false} onClick={(e) => visit(e, href)} aria-current={current === href ? "page" : undefined}
        className={cn("relative flex h-18 flex-col items-center justify-center gap-1 text-[length:min(0.75rem,3.9vw)] leading-4 font-medium transition-colors hover:text-ink active:bg-active lg:h-12 lg:flex-row lg:justify-start lg:gap-3 lg:px-5 lg:rounded-e-button lg:type-navigation lg:text-action lg:hover:bg-hover", current === href ? "text-on-nav-active lg:bg-side-active" : "text-nav-muted")}
      >
        <Marker on={current === href} />
        <span aria-hidden className={cn("max-lg:-my-1 max-lg:rounded-button max-lg:px-[min(1rem,5vw)] max-lg:py-1", current === href && "max-lg:bg-nav-active")}><Icon className={cn("block size-[min(1.5rem,7.5vw)] lg:size-5", current === href ? "stroke-strong" : "stroke-rest")} /></span>
        <span className="whitespace-nowrap">{t(`navigation.${name}`)}</span>
      </Link>
    </li>
  );
  const side = (href: string, label: string, Icon: LucideIcon) => (
    <Link href={href} aria-current={path === href ? "page" : undefined} className={cn("relative flex min-h-11 items-center gap-3 rounded-e-button px-5 text-small hover:bg-hover hover:text-ink", path === href ? "bg-side-active text-on-nav-active" : "text-nav-muted")}>
      <Marker on={path === href} /><Icon aria-hidden className="size-5 stroke-rest" />{label}
    </Link>
  );
  return (
    <nav data-shell aria-label={t("navigation.label")} className="fixed inset-x-0 bottom-0 z-30 border-t border-nav-line bg-nav pb-safe max-lg:shadow-navigation lg:border-side-line lg:bg-side lg:inset-y-0 lg:right-auto lg:flex lg:w-60 lg:flex-col lg:overflow-y-auto lg:border-r lg:border-t-0">
      <Link href="/" aria-label={t("navigation.home")} className="mx-5 mb-5 mt-7 hidden min-h-12 items-center lg:flex"><BrandLogo decorative variant="horizontal" className="text-[length:24px]" /></Link>
      <ul className="mx-auto flex max-w-xl items-center lg:mx-0 lg:max-w-none lg:flex-col lg:items-stretch">
        {tab(TABS[0])}
        {tab(TABS[1])}
        <li className="flex flex-1 justify-center lg:order-first lg:mb-4 lg:px-5">
          <button type="button" aria-haspopup="dialog" aria-expanded={adding} onClick={openAddSheet}
            className={"inline-flex size-[min(3.5rem,17.5vw)] flex-col items-center justify-center rounded-quick bg-quick text-[length:min(0.75rem,3.9vw)] leading-4 font-semibold text-on-quick shadow-quick transition-[background-color,scale] duration-(--motion-fast) hover:bg-primary-hover active:scale-(--motion-press-scale) active:bg-primary-active lg:h-12 lg:w-full lg:flex-row lg:gap-2 lg:rounded-button lg:type-button lg:text-action"}>
            <Plus aria-hidden className="size-[min(1.5rem,7.5vw)] stroke-heavy lg:size-5" />{t("navigation.add")}
          </button>
        </li>
        {tab(TABS[2])}
        {tab(TABS[3])}
      </ul>
      <div className="hidden lg:mt-8 lg:block">
        <p className="meta px-5 pb-2 text-nav-muted">{t("navigation.insights")}</p>
        {side("/schrank/statistik", t("navigation.statistics"), ChartNoAxesColumn)}
        <p className="meta px-5 pb-2 pt-6 text-nav-muted">{t("navigation.system")}</p>
        {side("/einstellungen", t("navigation.settings"), Settings)}
        <a href={docsUrl(t.locale)} target="_blank" rel="noopener noreferrer" className="flex min-h-11 items-center gap-3 rounded-e-button px-5 text-small text-nav-muted hover:bg-hover hover:text-ink">
          <BookOpen aria-hidden className="size-5 stroke-rest" />{t("navigation.docs")}<ArrowUpRight aria-hidden className="ml-auto size-4 shrink-0" />
        </a>
      </div>
      <p className="mt-auto hidden truncate border-t border-line px-5 py-4 text-small text-nav-muted lg:block">{userName}</p>
    </nav>
  );
}
