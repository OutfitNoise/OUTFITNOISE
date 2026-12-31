"use client";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useT } from "@/i18n/client";

const PLACES = [["today", "/"], ["tomorrow", "/?tag=morgen"], ["week", "/woche"]] as const;
const other = "inline-flex min-h-11 items-center type-display text-title text-muted hover:text-ink";

/** Three ways to look at the same plans. The current one is the title of the page. A later day belongs to the week and leads back there, or to its journey. */
export function DayNav({ current, later, trip }: { current: "today" | "tomorrow" | "week" | null; later?: string; trip?: { id: string; place: string } | null }) {
  const t = useT();
  return (
    <div className="flex flex-wrap items-baseline gap-x-4">
      {current === null
        ? <><Link href={trip ? `/reisen/${trip.id}` : "/woche"} className={other}><span className="min-w-0 break-words"><ArrowLeft aria-hidden className="-mt-0.5 mr-1 inline size-5" />{trip ? trip.place : t("today.week")}</span></Link><h1>{later}</h1></>
        : PLACES.map(([name, href]) => (name === current ? <h1 key={name}>{t(`today.${name}`)}</h1> : <Link key={name} href={href} className={other}>{t(`today.${name}`)}</Link>))}
    </div>
  );
}
