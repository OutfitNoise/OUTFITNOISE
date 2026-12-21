"use client";
import { ArrowLeft, Search, Settings } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import Link from "next/link";
import { usePathname } from "next/navigation";

const PARENT: Record<string, [href: string, label: string]> = {
  "/schrank/statistik": ["/schrank", "Closet"],
  "/outfits/neu": ["/outfits", "Outfits"],
  "/outfits/kritik": ["/noise", "Noise AI"],
  "/einstellungen": ["/", "Heute"],
  "/einstellungen/memory": ["/einstellungen", "Einstellungen"],
  "/stil/inspiration": ["/stil", "Style DNA"],
  "/stil": ["/einstellungen", "Einstellungen"],
};
const icon = "grid size-[48px] shrink-0 place-items-center hover:bg-hover active:bg-active";

/** Phones and tablets only. Wide screens have the sidebar. */
export function TopBar() {
  const path = usePathname();
  const parent = PARENT[path];
  return (
    <header data-shell className="sticky top-0 z-30 border-b border-line bg-background pt-safe lg:hidden">
      <div className="flex h-14 items-center justify-between pl-[16px] pr-[4px] md:pl-6 md:pr-3">
        {parent
          ? <Link href={parent[0]} className="-ml-2 inline-flex min-h-12 min-w-0 items-center gap-[8px] px-2 font-condensed text-action font-semibold uppercase"><ArrowLeft aria-hidden className="size-5" />{parent[1]}</Link>
          : (
            <div className="@container min-w-0 flex-1">
              <Link href="/" aria-label="OUTFITNOISE, zur Startseite" className="inline-flex min-h-12 min-w-11 items-center">
                <BrandLogo decorative variant="horizontal" className="text-[length:20px] @max-[170px]:hidden" />
                <BrandLogo decorative variant="mark" className="@min-[170px]:hidden" />
              </Link>
            </div>
          )}
        <div className="flex shrink-0">
          {path !== "/schrank" && <Link href="/schrank#suche" aria-label="Closet durchsuchen" className={icon}><Search aria-hidden className="size-[22px]" /></Link>}
          {path !== "/einstellungen" && <Link href="/einstellungen" aria-label="Einstellungen" className={icon}><Settings aria-hidden className="size-[22px]" /></Link>}
        </div>
      </div>
    </header>
  );
}
