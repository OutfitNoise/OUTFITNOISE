import { cva } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Outside ui.tsx, because server components call these as plain functions.
const merge = extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["hero", "title", "heading", "sub", "action", "body", "small", "meta"] }] } } });
export const cn = (...classes: ClassValue[]) => merge(clsx(classes));

export const buttonStyle = cva(
  "inline-flex items-center justify-center gap-2 rounded-button px-4 text-center type-button text-action transition-[background-color,border-color,opacity,scale] duration-(--motion-fast) not-disabled:hover:scale-(--motion-hover-scale) active:scale-(--motion-press-scale) disabled:opacity-45 disabled:active:scale-100",
  {
    variants: {
      look: {
        primary: "bg-primary text-on-primary shadow-button hover:bg-primary-hover active:bg-primary-active disabled:bg-disabled disabled:text-muted disabled:opacity-100 disabled:shadow-none",
        quiet: "border border-control bg-transparent text-ink hover:bg-hover active:bg-active aria-pressed:border-selected aria-pressed:bg-selected aria-pressed:text-on-selected",
        plain: "text-ink hover:bg-hover active:bg-active",
        danger: "border border-error bg-transparent text-error hover:bg-hover active:bg-active",
      },
      size: { tall: "min-h-13 py-2", normal: "min-h-12 py-1.5", small: "min-h-11 px-3 py-1 text-body" },
    },
    defaultVariants: { look: "quiet", size: "normal" },
  },
);
