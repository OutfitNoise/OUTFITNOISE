"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useT } from "@/i18n/client";

const PLACES = [["today", "/"], ["tomorrow", "/?tag=morgen"], ["week", "/woche"], ["ahead", "/spaeter"]] as const;
const other = "inline-flex min-h-11 items-center type-display text-muted hover:text-ink";

/** Four ways to look at the same plans, from near to far. The current one is the title of the page. A later day has its own title and a way back to where it belongs. */
export function DayNav({ current, later }: { current: (typeof PLACES)[number][0] | null; later?: { title: string; back: { href: string; name: string } } }) {
  const t = useT();
  if (current === null) return later && (
    <div className="flex flex-wrap items-baseline gap-x-4">
      <Link href={later.back.href} className={`${other} text-title`}><span className="min-w-0 break-words"><ArrowLeft aria-hidden className="-mt-0.5 mr-1 inline size-5" />{later.back.name}</span></Link>
      <h1 className="min-w-0 break-words hyphens-auto">{later.title}</h1>
    </div>
  );
  return (
    <div className="flex flex-wrap items-baseline gap-x-3 text-days md:gap-x-5">
      {PLACES.map(([name, href]) => (name === current ? <h1 key={name} className="text-days">{t(`today.${name}`)}</h1> : <Link key={name} href={href} className={other}>{t(`today.${name}`)}</Link>))}
    </div>
  );
}
