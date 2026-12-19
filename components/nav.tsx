"use client";
import { CalendarCheck, Layers, Settings, Shirt } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/components/ui";

const ENTRIES = [
  { href: "/", label: "Heute", Icon: CalendarCheck },
  { href: "/schrank", label: "Schrank", Icon: Shirt },
  { href: "/outfits", label: "Outfits", Icon: Layers },
];

export function Nav() {
  const path = usePathname();
  const on = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <nav aria-label="Hauptbereiche" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-safe lg:inset-y-0 lg:right-auto lg:w-52 lg:border-r lg:border-t-0 lg:px-3 lg:pt-8">
      <ul className="mx-auto flex max-w-xl lg:flex-col lg:gap-1">
        {ENTRIES.map(({ href, label, Icon }) => (
          <li key={href} className="flex-1">
            <Link href={href} aria-current={on(href) ? "page" : undefined} className={cn("flex min-h-15 flex-col items-center justify-center gap-0.5 rounded-control text-small active:opacity-60 lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:px-3", on(href) ? "font-semibold text-ink" : "text-muted")}>
              <Icon aria-hidden className="size-5.5" strokeWidth={on(href) ? 2.25 : 1.75} />{label}
            </Link>
          </li>
        ))}
        <li className="hidden lg:block">
          <Link href="/einstellungen" aria-current={on("/einstellungen") ? "page" : undefined} className={cn("flex min-h-11 items-center gap-3 rounded-control px-3 text-small", on("/einstellungen") ? "font-semibold" : "text-muted")}><Settings aria-hidden className="size-5.5" strokeWidth={1.75} />Einstellungen</Link>
        </li>
      </ul>
    </nav>
  );
}
