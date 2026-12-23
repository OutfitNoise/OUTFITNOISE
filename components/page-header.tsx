import { ArrowLeft } from "lucide-react";
import Link from "next/link";

/** On phones the bar at the top holds the way back. */
export const PageHeader = ({ title, back, backLabel }: { title: string; back: string; backLabel: string }) => (
  <header>
    <Link href={back} className="-ml-1 mb-2 hidden min-h-11 items-center gap-2 pr-2 type-navigation text-action text-secondary hover:text-ink lg:inline-flex"><ArrowLeft aria-hidden className="size-5" />{backLabel}</Link>
    <h1 className="ornament">{title}</h1>
  </header>
);
