import { cva } from "class-variance-authority";
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// Outside ui.tsx, because server components call these as plain functions.
const merge = extendTailwindMerge({ extend: { classGroups: { "font-size": [{ text: ["title", "body", "small"] }] } } });
export const cn = (...classes: ClassValue[]) => merge(clsx(classes));

export const buttonStyle = cva(
  "inline-flex items-center justify-center gap-2 rounded-control px-4 text-center font-medium transition-[background-color,opacity,transform] duration-150 active:scale-[0.98] disabled:opacity-45 disabled:active:scale-100",
  {
    variants: {
      look: {
        primary: "bg-accent text-on-accent active:opacity-85",
        quiet: "bg-surface text-ink active:opacity-75",
        plain: "text-accent underline-offset-4 hover:underline active:opacity-60",
        danger: "bg-transparent text-error ring-1 ring-inset ring-error active:opacity-60",
      },
      size: { tall: "min-h-13 py-2", normal: "min-h-11 py-1.5", small: "min-h-11 px-3 py-1 text-small" },
    },
    defaultVariants: { look: "quiet", size: "normal" },
  },
);
