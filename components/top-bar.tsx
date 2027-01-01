"use client";
import { ArrowLeft, Search, Settings } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@/components/use-query";
import { useT } from "@/i18n/client";

type Parent = [href: string, label: "closet" | "outfits" | "noise" | "today" | "settings" | "styleDna" | "week" | "trips"];
const PARENT: Record<string, Parent> = {
  "/schrank/statistik": ["/schrank", "closet"],
  "/outfits/neu": ["/outfits", "outfits"],
  "/outfits/kritik": ["/noise", "noise"],
  "/einstellungen": ["/", "today"],
  "/einstellungen/erscheinungsbild": ["/einstellungen", "settings"],
  "/einstellungen/memory": ["/einstellungen", "settings"],
  "/stil/inspiration": ["/stil", "styleDna"],
  "/stil": ["/einstellungen", "settings"],
  "/reisen": ["/woche", "week"],
  "/termine": ["/woche", "week"],
};
const icon = "grid size-[48px] shrink-0 place-items-center rounded-button hover:bg-hover active:bg-active";

/** Phones and tablets only. Wide screens have the sidebar. */
export function TopBar() {
  const t = useT();
  const path = usePathname();
  const query = useQuery();
  // Who builds an outfit with a piece from the closet goes back to that piece.
  const piece = query.get("teil");
  const parent: Parent | undefined = path === "/outfits/neu" && piece ? [`/schrank?teil=${encodeURIComponent(piece)}`, "closet"] : path.startsWith("/reisen/") ? ["/reisen", "trips"]
    // Somebody brings a look and chooses the event for it.
    : path === "/termine" && query.get("teile") ? ["/outfits", "outfits"] : PARENT[path];
  return (
    <header data-shell className="sticky top-0 z-30 border-b border-line bg-background pt-safe lg:hidden">
      <div className="flex h-14 items-center justify-between pl-[16px] pr-[4px] md:pl-6 md:pr-3">
        {parent
          ? <Link href={parent[0]} className="-ml-2 inline-flex min-h-12 min-w-0 items-center gap-[8px] px-2 type-navigation text-action"><ArrowLeft aria-hidden className="size-5" />{t(`navigation.${parent[1]}`)}</Link>
          : (
            <div className="@container min-w-0 flex-1">
              <Link href="/" aria-label={t("navigation.home")} className="inline-flex min-h-12 min-w-11 items-center">
                <BrandLogo decorative variant="horizontal" className="text-[length:20px] @max-[170px]:hidden" />
                <BrandLogo decorative variant="mark" className="@min-[170px]:hidden" />
              </Link>
            </div>
          )}
        <div className="flex shrink-0">
          {path !== "/schrank" && <Link href="/schrank#suche" aria-label={t("navigation.searchCloset")} className={icon}><Search aria-hidden className="size-[22px]" /></Link>}
          {path !== "/einstellungen" && <Link href="/einstellungen" aria-label={t("navigation.settings")} className={icon}><Settings aria-hidden className="size-[22px]" /></Link>}
        </div>
      </div>
    </header>
  );
}
