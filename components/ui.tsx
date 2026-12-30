"use client";
import type { VariantProps } from "class-variance-authority";
import { Check, Circle, CircleDot, LoaderCircle, Square, SquareCheck, TriangleAlert, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useEffect, useId, useRef, type ComponentProps, type ReactNode } from "react";
import { buttonStyle, cn } from "@/components/style";
import { useT } from "@/i18n/client";
import { CHATGPT_USAGE_URL } from "@/lib/ai/chatgpt-errors";

export { buttonStyle, cn };

export function Button({ look, size, busy, className, children, ...rest }: ComponentProps<"button"> & VariantProps<typeof buttonStyle> & { busy?: boolean }) {
  return (
    <button type="button" aria-busy={busy || undefined} className={cn(buttonStyle({ look, size }), className)} {...rest}>
      {busy && <LoaderCircle aria-hidden className="size-5 animate-spin" />}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: ComponentProps<"button"> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cn("inline-grid size-11 shrink-0 place-items-center rounded-button text-ink transition-colors duration-(--motion-fast) hover:bg-hover active:bg-active disabled:opacity-40", className)} {...rest}>
      {children}
    </button>
  );
}

/** Pulling the handle down closes the sheet. Only the handle listens, so scrolling the content stays untouched. */
export function SheetHandle({ onDown }: { onDown: () => void }) {
  const from = useRef<number | null>(null);
  return (
    <div
      aria-hidden className="flex h-6 shrink-0 touch-none items-center justify-center lg:hidden"
      onPointerDown={(e) => { from.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerUp={(e) => { if (from.current !== null && e.clientY - from.current > 48) onDown(); from.current = null; }}
      onPointerCancel={() => { from.current = null; }}
    ><span className="h-0.5 w-10 rounded-badge bg-control" /></div>
  );
}

/** Opens from the bottom on a phone, as a centred panel on wide screens. Focus returns to where it came from. */
export function Sheet({ open, onOpenChange, title, description, children, footer }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; footer?: ReactNode;
}) {
  const t = useT();
  const opener = useRef<Element | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay data-[state=open]:animate-appear" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          // The dialog knows only its own trigger, and a sheet is opened by state. So the place it was opened from is kept here.
          onOpenAutoFocus={() => { opener.current = document.activeElement; }}
          onCloseAutoFocus={(e) => { if (opener.current instanceof HTMLElement && opener.current.isConnected) { e.preventDefault(); opener.current.focus(); } }}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[85dvh] flex-col overflow-clip rounded-t-sheet border-t border-line-strong bg-popover shadow-dialog data-[state=open]:animate-rise md:max-w-xl md:border-x lg:bottom-auto lg:top-1/2 lg:[translate:0_-50%] lg:rounded-dialog lg:border"
        >
          <SheetHandle onDown={() => onOpenChange(false)} />
          <div className="flex items-start justify-between gap-4 pl-4 pr-2 lg:pt-3">
            <div className="min-w-0 pt-1.5">
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description className="text-small text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild><IconButton label={t("common.close")}><X aria-hidden className="size-5" /></IconButton></Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3">{children}</div>
          {footer && <div className="border-t border-line px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** Shows how a chip works before it is tapped: round for one of several, square for as many as you like. */
export function PickSign({ many, on }: { many?: boolean; on?: boolean }) {
  if (many) return on ? <SquareCheck aria-hidden className="size-5 shrink-0" /> : <Square aria-hidden className="size-5 shrink-0" />;
  return <><Circle aria-hidden className="size-5 shrink-0 group-has-checked:hidden" /><CircleDot aria-hidden className="hidden size-5 shrink-0 group-has-checked:block" /></>;
}

/** One choice out of a few, as native radio buttons. The round sign says "one of these"; where several count, the sign is square. */
export function Choice<T extends string>({ legend, hideLegend, hint, options, value, onChange, className }: {
  legend: ReactNode; hideLegend?: boolean; hint?: ReactNode; options: readonly { value: T; label: string }[]; value: T | null; onChange: (value: T) => void; className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={className}>
      <legend className={hideLegend ? "sr-only" : "mb-2 text-small font-medium text-secondary"}>{legend}</legend>
      {hint && <p className="mb-2 text-small text-muted">{hint}</p>}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="group relative inline-flex min-h-11 items-center gap-2 rounded-button border border-control px-3 type-label text-action hyphens-auto wrap-anywhere hover:bg-hover has-checked:border-selected has-checked:bg-selected has-checked:text-on-selected has-focus-visible:focus-ring">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="absolute inset-0 size-full cursor-pointer opacity-0" />
            <PickSign />
            {o.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="peer sr-only" />
      <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-[min(var(--radius-badge),0.375rem)] ring-1 ring-inset ring-control peer-focus-visible:focus-ring", checked && "bg-primary text-on-primary ring-primary")}>
        {checked && <Check className="size-4" />}
      </span>
      <span className="wrap-anywhere"><span className="hyphens-auto">{label}</span>{hint && <span className="block text-small text-muted">{hint}</span>}</span>
    </label>
  );
}

const control = "block min-h-12 w-full rounded-input bg-surface px-3 py-2 text-body text-ink ring-1 ring-inset ring-control placeholder:text-muted aria-invalid:ring-error";
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-small font-medium text-secondary">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-small text-muted">{hint}</span>}
    </label>
  );
}
export const Input = ({ className, ...rest }: ComponentProps<"input">) => <input className={cn(control, className)} {...rest} />;
export const Area = ({ className, ...rest }: ComponentProps<"textarea">) => <textarea className={cn(control, "min-h-24", className)} {...rest} />;
/**
 * An open list stands alone: Escape closes the list and not the sheet around it, and the sheet does not hold the list still
 * while it scrolls. Sheets listen on the document, so these events stop before they get there.
 */
const keepInList = (e: Event) => {
  if (e instanceof KeyboardEvent && e.key !== "Escape") return;
  if (e.target instanceof Element && CSS.supports("selector(:open)") && e.target.closest("select:open")) e.stopPropagation();
};
/** The list itself is styled in app/globals.css. */
export function Select({ className, ...rest }: ComponentProps<"select">) {
  // The same function counts once, however many lists there are.
  useEffect(() => { for (const kind of ["keydown", "wheel", "touchmove"]) window.addEventListener(kind, keepInList, { capture: true, passive: true }); }, []);
  return <select className={cn(control, "flex items-center justify-between gap-2 wrap-anywhere", className)} {...rest} />;
}

/** Our own sentences name one address outside the app: where a ChatGPT plan shows its limit. There the person can do something about it. */
export function withUsageLink(text: string): ReactNode {
  const name = CHATGPT_USAGE_URL.replace("https://", "");
  const [before, after] = text.split(name);
  if (after === undefined) return text;
  return <>{before}<a href={CHATGPT_USAGE_URL} target="_blank" rel="noopener noreferrer" className="link break-words">{name}</a>{after}</>;
}

export function Message({ tone = "info", children, className }: { tone?: "info" | "error" | "ok" | "warn"; children: ReactNode; className?: string }) {
  const color = { info: "text-ink", error: "text-error", ok: "text-ok", warn: "text-warn" }[tone];
  return (
    <p role={tone === "error" ? "alert" : "status"} className={cn("text-small", color, className)}>
      {/* Error and signal red are close, so the sign tells them apart. */}
      {tone === "error" && <TriangleAlert aria-hidden className="-mt-0.5 mr-1.5 inline size-4" />}
      {typeof children === "string" ? withUsageLink(children) : children}
    </p>
  );
}
