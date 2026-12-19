import { ArrowLeft } from "lucide-react";
import Link from "next/link";

export const PageHeader = ({ title, back, backLabel }: { title: string; back: string; backLabel: string }) => (
  <header>
    <Link href={back} className="-ml-1 inline-flex min-h-11 items-center gap-1 text-small text-accent"><ArrowLeft aria-hidden className="size-4" />{backLabel}</Link>
    <h1>{title}</h1>
  </header>
);
