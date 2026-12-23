import type { ReactNode } from "react";
import { BrandLogo } from "@/components/brand-logo";
import { LanguageSwitcher } from "@/components/language-switcher";
import { cn } from "@/components/style";
import { getT } from "@/i18n/server";

const STEPS = 3;
/** The steps between the new account and the style questions. None of them has to be answered. */
export async function StartFrame({ step, title, lead, wide, children }: { step: 1 | 2 | 3; title: string; lead?: ReactNode; wide?: boolean; children: ReactNode }) {
  const t = await getT();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-30 border-b border-line bg-background pt-safe">
        <div className={cn("mx-auto flex min-h-14 flex-wrap items-center justify-between gap-x-2 px-4 md:px-6", wide ? "max-w-6xl" : "max-w-2xl")}>
          <BrandLogo decorative variant="mark" />
          <p className="meta text-muted">{t("start.step", { step, steps: STEPS })}</p>
          {/* The first step is the list itself. */}
          {step > 1 && <LanguageSwitcher className="-mr-3" />}
        </div>
        <div role="progressbar" aria-label={t("start.progress")} aria-valuemin={1} aria-valuemax={STEPS} aria-valuenow={step} className="flex gap-1">
          {Array.from({ length: STEPS }, (_, i) => <span key={i} className={cn("h-1 flex-1 rounded-badge", i < step ? "bg-primary" : "bg-line")} />)}
        </div>
      </header>
      <main id="inhalt" className={cn("mx-auto w-full flex-1 px-4 pt-8 md:px-6", wide ? "max-w-6xl lg:pb-10" : "max-w-2xl pb-10")}>
        <h1 className="ornament">{title}</h1>
        <div className="mb-8 mt-3 max-w-prose text-secondary">{lead}</div>
        {children}
      </main>
    </div>
  );
}
