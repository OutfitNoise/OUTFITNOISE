import { ArrowRight, ArrowUpRight, type LucideIcon } from "lucide-react";
import Link from "next/link";

/** One thing to do: icon, name, one line of explanation. The whole row is the target. An address outside the app opens in a new tab. */
export const ActionRow = ({ href, replace, Icon, title, text }: { href: string; replace?: boolean; Icon: LucideIcon; title: string; text: string }) => {
  const outside = href.startsWith("https://");
  const Arrow = outside ? ArrowUpRight : ArrowRight;
  return (
    <Link href={href} replace={replace} {...(outside && { target: "_blank", rel: "noopener noreferrer" })} className="group flex min-h-16 items-center gap-4 border-b border-line py-3 hover:bg-hover active:bg-active">
      <Icon aria-hidden className="size-6 shrink-0 stroke-rest" />
      <span className="min-w-0 flex-1"><span className="block type-name text-sub">{title}</span><span className="block text-small text-muted">{text}</span></span>
      <Arrow aria-hidden className="mr-1 size-5 shrink-0 text-muted transition-transform group-hover:[translate:0.25rem] group-hover:text-ink" />
    </Link>
  );
};
