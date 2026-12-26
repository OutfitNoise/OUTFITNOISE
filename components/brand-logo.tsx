import { cn } from "@/components/style";

/** The mark comes from OUTFITNOISE.svg as a mask, so it takes the text colour. The font size sets the size of the whole logo. Rules: docs/design/logo.md. */
export const BrandLogo = ({ variant, tone = "brand", decorative, className }: {
  variant: "horizontal" | "stacked" | "mark"; tone?: "brand" | "light" | "dark"; /** The surrounding link already has a name. */ decorative?: boolean; className?: string;
}) => {
  const alone = variant === "mark" && !decorative ? { role: "img", "aria-label": "OUTFITNOISE" } : {};
  return (
    <span aria-hidden={decorative || undefined} {...alone} className={cn("brand-logo", `brand-logo--${variant} brand-logo--${tone}`, className)}>
      <span aria-hidden className="brand-logo__mark" />
      {variant !== "mark" && <span translate="no" className="brand-logo__word">OUTFITNOISE</span>}
    </span>
  );
};
