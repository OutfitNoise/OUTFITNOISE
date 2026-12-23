"use client";
import { Check, Languages, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useState, useTransition } from "react";
import { setLocaleAction } from "@/app/actions/settings";
import { cn, IconButton, Message } from "@/components/ui";
import { useT } from "@/i18n/client";
import { LOCALE_LIST, LOCALES } from "@/i18n/config";

/** Changes only the language: the action refreshes the page in place, so inputs, steps and drafts stay. */
export function LanguageList({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const [busy, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const choose = (locale: string) => start(async () => {
    const result = await setLocaleAction(locale).catch(() => ({ ok: false }));
    setFailed(!result.ok);
    if (result.ok) onDone?.();
  });
  return (
    <>
      <ul aria-label={t("common.language.label")} aria-busy={busy} className="divide-y divide-line">
        {LOCALE_LIST.map((locale) => (
          <li key={locale}>
            <button type="button" lang={locale} disabled={busy} aria-current={locale === t.locale || undefined} onClick={() => choose(locale)}
              className={cn("flex min-h-12 w-full items-center justify-between gap-4 px-4 text-start hover:bg-hover active:bg-active", locale === t.locale ? "text-ink" : "text-secondary")}>
              {LOCALES[locale].nativeName}{locale === t.locale && <Check aria-hidden className="size-5" />}
            </button>
          </li>
        ))}
      </ul>
      <div aria-live="polite">{failed && <Message tone="error" className="px-4 py-3">{t("common.failed")}</Message>}</div>
    </>
  );
}

/** A sheet on a phone, a small menu below the button on wide screens. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("relative", className)}>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Trigger aria-label={t("common.language.current", { language: LOCALES[t.locale].nativeName })} className="inline-flex min-h-11 items-center gap-2 rounded-button px-3 text-small text-secondary hover:bg-hover hover:text-ink active:bg-active">
          <Languages aria-hidden className="size-5" />{LOCALES[t.locale].nativeName}
        </Dialog.Trigger>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay data-[state=open]:animate-appear lg:bg-transparent" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-x-0 bottom-0 z-50 overflow-clip rounded-t-sheet border-t border-line-strong bg-popover pb-safe shadow-dialog text-start data-[state=open]:animate-rise lg:absolute lg:inset-x-auto lg:bottom-auto lg:end-0 lg:top-full lg:w-56 lg:rounded-popover lg:border lg:data-[state=open]:animate-none">
          <div className="flex items-center justify-between ps-4 pe-2 pt-2 lg:sr-only">
            <Dialog.Title>{t("common.language.label")}</Dialog.Title>
            <Dialog.Close asChild><IconButton label={t("common.close")}><X aria-hidden className="size-5" /></IconButton></Dialog.Close>
          </div>
          <LanguageList onDone={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Root>
    </div>
  );
}
