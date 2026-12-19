"use client";
import type { VariantProps } from "class-variance-authority";
import { Check, LoaderCircle, X } from "lucide-react";
import { Dialog } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { buttonStyle, cn } from "@/components/style";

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
    <button type="button" aria-label={label} title={label} className={cn("inline-grid size-11 shrink-0 place-items-center rounded-full text-ink transition-opacity active:opacity-60 disabled:opacity-40", className)} {...rest}>
      {children}
    </button>
  );
}

/** Opens from the bottom on a phone, as a centred panel on wide screens. Focus returns to the trigger. */
export function Sheet({ open, onOpenChange, title, description, children, footer }: {
  open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/45 data-[state=open]:animate-appear" />
        <Dialog.Content
          {...(description ? {} : { "aria-describedby": undefined })}
          className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[88dvh] max-w-xl flex-col rounded-t-2xl bg-raised data-[state=open]:animate-rise lg:bottom-auto lg:top-1/2 lg:-translate-y-1/2 lg:rounded-2xl"
        >
          <div className="flex items-start justify-between gap-4 pl-5 pr-2 pt-3">
            <div className="pt-2">
              <Dialog.Title>{title}</Dialog.Title>
              {description && <Dialog.Description className="text-small text-muted">{description}</Dialog.Description>}
            </div>
            <Dialog.Close asChild><IconButton label="Schließen"><X aria-hidden className="size-5" /></IconButton></Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-3">{children}</div>
          {footer && <div className="border-t border-line px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One choice out of a few, as native radio buttons. */
export function Choice<T extends string>({ legend, hideLegend, options, value, onChange, className }: {
  legend: string; hideLegend?: boolean; options: readonly { value: T; label: string }[]; value: T | null; onChange: (value: T) => void; className?: string;
}) {
  const name = useId();
  return (
    <fieldset className={className}>
      <legend className={hideLegend ? "sr-only" : "mb-2 font-medium"}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label key={o.value} className="relative inline-flex min-h-11 items-center rounded-full bg-surface px-4 text-small has-checked:bg-accent has-checked:text-on-accent has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} className="absolute inset-0 cursor-pointer opacity-0" />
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
      <span aria-hidden className={cn("mt-0.5 grid size-6 shrink-0 place-items-center rounded-md ring-1 ring-inset ring-control peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent", checked && "bg-accent text-on-accent ring-accent")}>
        {checked && <Check className="size-4" />}
      </span>
      <span>{label}{hint && <span className="block text-small text-muted">{hint}</span>}</span>
    </label>
  );
}

const control = "block min-h-11 w-full rounded-control bg-raised px-3 py-2 text-body text-ink ring-1 ring-inset ring-control placeholder:text-muted aria-invalid:ring-error";
export function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-small font-medium">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-small text-muted">{hint}</span>}
    </label>
  );
}
export const Input = ({ className, ...rest }: ComponentProps<"input">) => <input className={cn(control, className)} {...rest} />;
export const Area = ({ className, ...rest }: ComponentProps<"textarea">) => <textarea className={cn(control, "min-h-24", className)} {...rest} />;
export const Select = ({ className, ...rest }: ComponentProps<"select">) => <select className={cn(control, className)} {...rest} />;

export function Message({ tone = "info", children, className }: { tone?: "info" | "error" | "ok" | "warn"; children: ReactNode; className?: string }) {
  const color = { info: "text-ink", error: "text-error", ok: "text-ok", warn: "text-warn" }[tone];
  return <p role={tone === "error" ? "alert" : "status"} className={cn("text-small", color, className)}>{children}</p>;
}
