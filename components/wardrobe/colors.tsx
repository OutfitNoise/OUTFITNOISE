"use client";
import { ArrowUp, Check, Plus, X } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { Button, cn, IconButton, Input } from "@/components/ui";
import { useT } from "@/i18n/client";
import { nearestColor } from "@/lib/domain/color";
import { COLORS, NEUTRAL_SHADE } from "@/lib/domain/labels";
import { MAX_COLORS, type SecondaryColor } from "@/lib/domain/types";
import { capitalized, wordFor } from "@/lib/domain/words";

/** The colours of a garment by their part: the fabric, what else is in the fabric, and what is printed on it. */
export type Colors = { color: SecondaryColor | null; secondaryColors: SecondaryColor[]; printColors: SecondaryColor[] };
const round = "rounded-[min(var(--radius-badge),0.375rem)] ring-1 ring-inset ring-control";

/** Every colour gets an equal, hard-edged share. */
const blocks = (angle: number, hexes: string[]) => `linear-gradient(${angle}deg, ${hexes.map((c, i) => `${c} ${(i * 100) / hexes.length}% ${((i + 1) * 100) / hexes.length}%`).join(", ")})`;
/** How a fabric with this pattern looks from afar. A sketch in the colours of the piece, no picture of it. */
function fabric(pattern: string | null, hexes: string[]): CSSProperties {
  const [base, ...more] = hexes;
  if (!base) return {};
  if (!more.length) return { background: base };
  switch (pattern) {
    case "striped": return { background: `repeating-linear-gradient(90deg, ${hexes.map((c, i) => `${c} ${i * 5}px ${(i + 1) * 5}px`).join(", ")})` };
    case "checked":
    case "houndstooth": return { background: `${more.slice(0, 3).flatMap((c, i) => [0, 90].map((angle) => `repeating-linear-gradient(${angle}deg, ${c}99 ${i * 5}px ${i * 5 + 4}px, transparent ${i * 5 + 4}px 14px)`)).join(", ")}, ${base}` };
    case "gradient": return { background: `linear-gradient(180deg, ${hexes.join(", ")})` };
    case "color_block": return { background: blocks(180, hexes) };
    case "dotted": return { background: `radial-gradient(${more[0]} 32%, transparent 36%) 0 0 / 8px 8px, ${base}` };
    case "plain":
    case "graphic":
    case null:
    case "": return { background: blocks(180, [base, base, base, ...more]) };
    // Camouflage, flowers, batik and everything else: patches of the other colours on the base.
    default: return { background: `${more.map((c, i) => `radial-gradient(circle at ${[25, 70, 45, 85, 12, 60][i % 6]}% ${[30, 65, 85, 20, 75, 10][i % 6]}%, ${c} 0 22%, transparent 24%)`).join(", ")}, ${base}` };
  }
}

/** The fabric with its pattern, and in the middle the colours of the print. */
export function FabricSwatch({ color, secondaryColors, printColors, pattern, className }: { color: string | null; secondaryColors: SecondaryColor[]; printColors: SecondaryColor[]; pattern: string | null; className?: string }) {
  return (
    <span aria-hidden className={cn("grid shrink-0 place-items-center overflow-clip bg-tile", round, className)} style={fabric(pattern, [...(color ? [color] : []), ...secondaryColors.map((c) => c.hex)])}>
      {printColors.length > 0 && <span className={cn("size-4", round)} style={{ background: blocks(90, printColors.map((c) => c.hex)) }} />}
    </span>
  );
}

const same = (a: SecondaryColor, b: SecondaryColor) => a.name === b.name;

/** All colours to tap, and any other one by hand. */
function Palette({ chosen, onToggle }: { chosen: SecondaryColor[]; onToggle: (color: SecondaryColor) => void }) {
  const t = useT();
  const [hex, setHex] = useState(NEUTRAL_SHADE);
  const [name, setName] = useState("");
  return (
    <div className="mt-2 rounded-card border border-line p-3">
      <div className="-m-1 flex flex-wrap">
        {COLORS.map(([id, value]) => {
          const label = capitalized(wordFor(t, "colors", id));
          const on = chosen.some((c) => c.name === id);
          return (
            <button key={id} type="button" aria-label={label} title={label} aria-pressed={on} onClick={() => onToggle({ name: id, hex: value })} className="grid size-11 place-items-center">
              <span className={cn("size-8", round, on && "outline-3 outline-offset-2 outline-primary")} style={{ background: value }} />
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-small text-muted">{t("wardrobe.colors.otherHint")}</p>
      <div className="mt-2 flex gap-2">
        <input type="color" aria-label={t("wardrobe.colors.shade")} value={hex} onChange={(e) => setHex(e.target.value)} className="h-12 w-14 shrink-0 cursor-pointer rounded-input border border-control bg-surface p-1" />
        <Input aria-label={t("wardrobe.colors.shadeName")} placeholder={wordFor(t, "colors", nearestColor(hex, COLORS))} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        <IconButton label={t("wardrobe.colors.addShade")} className="size-12 rounded-input border border-control" onClick={() => { onToggle({ name: name.trim() || nearestColor(hex, COLORS), hex }); setName(""); }}><Plus aria-hidden className="size-5" /></IconButton>
      </div>
    </div>
  );
}

export function ColorEditor({ value, onChange, hints }: { value: Colors; onChange: (colors: Partial<Colors>) => void; /** How sure each part is. */ hints: Record<keyof Colors, ReactNode> }) {
  const t = useT();
  const [open, setOpen] = useState<keyof Colors | null>(null);
  const label = (color: SecondaryColor) => capitalized(wordFor(t, "colors", color.name));
  function row(color: SecondaryColor, part: string, remove: () => void, toBase?: () => void) {
    return (
      <li key={color.name} className="flex min-h-11 items-center gap-3">
        <span aria-hidden className={cn("size-7 shrink-0", round)} style={{ background: color.hex }} />
        <span className="min-w-0 flex-1 break-words">{label(color)}</span>
        {toBase && <IconButton label={t("wardrobe.colors.toBase", { color: label(color) })} onClick={toBase}><ArrowUp aria-hidden className="size-5" /></IconButton>}
        <IconButton label={t("wardrobe.colors.remove", { color: label(color), part })} onClick={remove}><X aria-hidden className="size-5" /></IconButton>
      </li>
    );
  }
  const toggle = (part: keyof Colors, count: number) => (
    <Button size="small" aria-expanded={open === part} onClick={() => setOpen(open === part ? null : part)}>
      {open === part ? <Check aria-hidden className="size-5" /> : <Plus aria-hidden className="size-5" />}
      {open === part ? t("common.done") : t(part === "color" && count ? "wardrobe.colors.change" : "wardrobe.colors.add", { part: t(`wardrobe.colors.${part}`) })}
    </Button>
  );
  const several = (part: "secondaryColors" | "printColors") => {
    const list = value[part];
    const title = t(`wardrobe.colors.${part}`);
    return (
      <div role="group" aria-label={title} className="border-t border-line pt-3">
        <p className="font-medium">{title}</p>
        <p className="text-small text-muted">{t(`wardrobe.colors.${part}Hint`)} {hints[part]}</p>
        {list.length > 0 && <ul className="mt-1">{list.map((c) => row(c, title, () => onChange({ [part]: list.filter((o) => o !== c) }), part === "secondaryColors" ? () => onChange({ color: c, secondaryColors: [...(value.color ? [value.color] : []), ...list.filter((o) => o !== c)] }) : undefined))}</ul>}
        <div className="mt-2">{(open === part || list.length < MAX_COLORS) && toggle(part, list.length)}</div>
        {open === part && <Palette chosen={list} onToggle={(c) => {
          if (list.some((o) => same(o, c))) onChange({ [part]: list.filter((o) => !same(o, c)) });
          else if (list.length < MAX_COLORS) onChange({ [part]: [...list, c] });
        }} />}
      </div>
    );
  };
  return (
    <fieldset className="space-y-3">
      <legend className="sr-only">{t("wardrobe.colors.title")}</legend>
      <div role="group" aria-label={t("wardrobe.colors.color")}>
        <p className="font-medium">{t("wardrobe.colors.color")}</p>
        <p className="text-small text-muted">{t("wardrobe.colors.colorHint")} {hints.color}</p>
        {value.color && <ul className="mt-1">{row(value.color, t("wardrobe.colors.color"), () => onChange({ color: null }))}</ul>}
        <div className="mt-2">{toggle("color", value.color ? 1 : 0)}</div>
        {open === "color" && <Palette chosen={value.color ? [value.color] : []} onToggle={(color) => { onChange({ color }); setOpen(null); }} />}
      </div>
      {several("secondaryColors")}
      {several("printColors")}
    </fieldset>
  );
}
