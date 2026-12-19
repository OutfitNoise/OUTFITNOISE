import { ArrowRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

/** One thing to do: icon, name, one line of explanation. The whole row is the target. */
export const ActionRow = ({ href, replace, Icon, title, text }: { href: string; replace?: boolean; Icon: LucideIcon; title: string; text: string }) => (
  <Link href={href} replace={replace} className="group flex min-h-16 items-center gap-4 border-b border-line py-3 hover:bg-hover active:bg-active">
    <Icon aria-hidden className="size-6 shrink-0" strokeWidth={1.75} />
    <span className="min-w-0 flex-1"><span className="block font-condensed text-sub font-semibold">{title}</span><span className="block text-small text-muted">{text}</span></span>
    <ArrowRight aria-hidden className="mr-1 size-5 shrink-0 text-muted transition-transform duration-150 group-hover:translate-x-1 group-hover:text-ink" />
  </Link>
);
