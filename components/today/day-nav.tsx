"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useT } from "@/i18n/client";

const PLACES = [["today", "/"], ["tomorrow", "/?tag=morgen"], ["week", "/woche"]] as const;
const other = "inline-flex min-h-11 items-center type-display text-title text-muted hover:text-ink";

/** Three ways to look at the same plans. The current one is the title of the page. A later day has its own title and a way back to where it belongs. */
export function DayNav({ current, later }: { current: "today" | "tomorrow" | "week" | null; later?: { title: string; back: { href: string; name: string } } }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-baseline gap-x-4">
      {current === null
        ? later && <><Link href={later.back.href} className={other}><span className="min-w-0 break-words"><ArrowLeft aria-hidden className="-mt-0.5 mr-1 inline size-5" />{later.back.name}</span></Link><h1 className="min-w-0 break-words hyphens-auto">{later.title}</h1></>
        : PLACES.map(([name, href]) => (name === current ? <h1 key={name}>{t(`today.${name}`)}</h1> : <Link key={name} href={href} className={other}>{t(`today.${name}`)}</Link>))}
    </div>
  );
}
