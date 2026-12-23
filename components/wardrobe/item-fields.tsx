"use client";
import { useId, type ReactNode } from "react";
import { SelectOrOwn } from "@/components/select-or-own";
import { Area, Field, Input, Select } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { Formatter } from "@/i18n/format";
import type { ScannedGarment } from "@/lib/ai/schemas";
import { CATEGORIES, categoryLabel, COLORS, MATERIALS, NEUTRAL_SHADE, PATTERNS } from "@/lib/domain/labels";
import { parsePrice } from "@/lib/domain/price";
import { BOTTOM_FITS, SEASONS, TOP_FITS, type Attribute, type Certainty, type ItemCategory, type Provenance } from "@/lib/domain/types";
import { capitalized, wordFor } from "@/lib/domain/words";
import type { ItemEdit } from "@/lib/server/items";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import { ColorEditor, FabricSwatch, type Colors } from "./colors";

const STEPS = [1, 2, 3, 4, 5] as const;
/** What the fields of a garment hold while a person edits them. "" means unknown. */
export type ItemValues = Colors & {
  name: string; category: ItemCategory | ""; layer: string; subcategory: string; pattern: string; material: string; fit: string;
  warmth: string; formality: string; waterproof: string; length: string; seasons: string[]; styleTags: string; detail: string; lettering: string; notes: string;
  brand: string; size: string; shopUrl: string; price: string; neverWear: boolean;
};
export const NO_VALUES: ItemValues = {
  name: "", category: "", layer: "", subcategory: "", color: null, secondaryColors: [], printColors: [], pattern: "", material: "", fit: "", warmth: "", formality: "", waterproof: "",
  length: "", seasons: [], styleTags: "", detail: "", lettering: "", notes: "", brand: "", size: "", shopUrl: "", price: "", neverWear: false,
};
const orEmpty = (value: string | number | boolean | null | undefined) => (value === null || value === undefined ? "" : String(value));
/** A colour that only has a name still gets a shade to show. */
const shadeOf = (name: string, hex: string | null) => hex ?? COLORS.find(([id]) => id === name)?.[1] ?? NEUTRAL_SHADE;

export const itemValues = (format: Formatter, g: WardrobeItem): ItemValues => ({
  name: g.name, category: g.category, layer: orEmpty(g.layer), subcategory: orEmpty(g.subcategory), color: g.colorName ? { name: g.colorName, hex: shadeOf(g.colorName, g.colorHex) } : null,
  secondaryColors: g.secondaryColors, printColors: g.printColors, pattern: orEmpty(g.pattern), material: orEmpty(g.material), fit: orEmpty(g.fit), warmth: orEmpty(g.warmth), formality: orEmpty(g.formality),
  waterproof: orEmpty(g.waterproof), length: orEmpty(g.length), seasons: g.seasons, styleTags: g.styleTags.join(", "), detail: orEmpty(g.detail), lettering: orEmpty(g.lettering), notes: orEmpty(g.notes),
  brand: orEmpty(g.brand), size: orEmpty(g.size), shopUrl: orEmpty(g.shopUrl), price: g.priceCents === null ? "" : format.number(g.priceCents / 100, { minimumFractionDigits: 2, useGrouping: false }), neverWear: g.neverWear,
});
/** What the AI saw on a photo. Answers kept from older versions lack the newer attributes. */
export const foundValues = (g: ScannedGarment): ItemValues => ({
  ...NO_VALUES, category: g.category.value ?? "", layer: orEmpty(g.layer.value), subcategory: orEmpty(g.subcategory.value), color: g.color.value, secondaryColors: g.secondaryColors.value ?? [], printColors: g.printColors?.value ?? [],
  pattern: orEmpty(g.pattern.value), material: orEmpty(g.material.value), fit: orEmpty(g.fit?.value), warmth: orEmpty(g.warmth.value), formality: orEmpty(g.formality.value), waterproof: orEmpty(g.waterproof.value),
  length: orEmpty(g.length.value), seasons: g.seasons.value ?? [], styleTags: (g.styleTags.value ?? []).join(", "), detail: orEmpty(g.detail.value), lettering: orEmpty(g.lettering?.value), brand: orEmpty(g.brand.value),
});
export const foundCertainty = (g: ScannedGarment): Provenance =>
  Object.fromEntries(Object.entries(g).flatMap(([name, found]) => (found && "certainty" in found && found.certainty !== "unknown" ? [[name, found.certainty]] : [])));
export const toEdit = ({ category, color, styleTags, price, ...v }: ItemValues): Omit<ItemEdit, "category"> => ({
  ...v, layer: (category === "top" && v.layer) ? (v.layer as "base" | "mid") : null, colorName: color?.name ?? null, colorHex: color?.hex ?? null,
  warmth: v.warmth ? Number(v.warmth) : null, formality: v.formality ? Number(v.formality) : null, waterproof: v.waterproof === "" ? null : v.waterproof === "true",
  length: (v.length || null) as ItemEdit["length"], seasons: v.seasons as ItemEdit["seasons"], styleTags: styleTags.split(",").map((tag) => tag.trim()).filter(Boolean), priceCents: price.trim() ? parsePrice(price) : null,
});

function Section({ title, text, children }: { title: string; text?: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="space-y-4 border-t border-line pt-4">
      <div><h3 id={id}>{title}</h3>{text && <p className="text-small text-muted">{text}</p>}</div>
      {children}
    </section>
  );
}

/**
 * Everything that can be said about a garment. The same fields before it is saved and afterwards. `omit` leaves out what
 * the place around it already asks for.
 */
export function ItemFields({ values, set, certainty, omit = [] }: { values: ItemValues; set: (change: Partial<ItemValues>) => void; /** Where each value comes from. Without it nothing is said. */ certainty?: Partial<Record<Attribute, Certainty>>; omit?: readonly (keyof ItemValues)[] }) {
  const t = useT();
  const { category } = values;
  const origin = (attribute: Attribute) => certainty && t(`wardrobe.form.certainty.${certainty[attribute] ?? "unknown"}`);
  const shows = (field: keyof ItemValues) => !omit.includes(field);
  const text = (field: "name" | "subcategory" | "brand" | "size" | "detail" | "lettering" | "styleTags" | "price", max: number, more: object = {}) =>
    <Input name={field} maxLength={max} value={values[field]} onChange={(e) => set({ [field]: e.target.value })} {...more} />;
  const unknown = <option value="">{t("wardrobe.form.dontKnow")}</option>;
  const choose = (field: "layer" | "warmth" | "formality" | "waterproof" | "length", options: [value: string, label: string][]) =>
    <Select name={field} value={values[field]} onChange={(e) => set({ [field]: e.target.value })}>{unknown}{options.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</Select>;
  const words = (kind: "patterns" | "materials", list: readonly string[]) => list.map((value) => ({ value, label: capitalized(wordFor(t, kind, value)) }));
  const steps = (scale: "warmth" | "formality") => STEPS.map((n): [string, string] => [String(n), `${n} · ${t(`wardrobe.${scale}.${n}`)}`]);
  const own = { empty: t("wardrobe.form.dontKnow"), own: t("wardrobe.form.other") };
  const wearable = category !== "shoes" && category !== "accessory";
  const fits = category === "pants" || category === "skirt" ? BOTTOM_FITS : TOP_FITS;
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        {shows("name") && <Field label={t("wardrobe.form.name")} hint={t("wardrobe.form.nameHint")}>{text("name", 80)}</Field>}
        <div className="grid grid-cols-2 items-start gap-3">
          {shows("category") && (
            <Field label={t("wardrobe.form.category")}>
              <Select name="category" value={category} onChange={(e) => set({ category: e.target.value as ItemCategory })}>
                {!category && <option value="" disabled>{t("wardrobe.photo.what")}</option>}
                {CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(t, c)}</option>)}
              </Select>
            </Field>
          )}
          {category === "top"
            ? <Field label={t("wardrobe.form.layer")} hint={origin("layer")}>{choose("layer", [["base", t("wardrobe.form.base")], ["mid", t("wardrobe.form.mid")]])}</Field>
            : wearable && <Field label={t("wardrobe.form.length")} hint={origin("length")}>{choose("length", [["short", t("wardrobe.form.short")], ["regular", t("wardrobe.form.regular")], ["long", t("wardrobe.form.long")]])}</Field>}
        </div>
        {shows("subcategory") && <Field label={t("wardrobe.form.type")} hint={origin("subcategory")}>{text("subcategory", 60, { placeholder: t("wardrobe.form.typeExample") })}</Field>}
        <div className="grid grid-cols-2 items-start gap-3">
          {shows("brand") && <Field label={t("wardrobe.form.brand")}>{text("brand", 60)}</Field>}
          {shows("size") && <Field label={t("wardrobe.form.size")}>{text("size", 20)}</Field>}
        </div>
        {wearable && <SelectOrOwn label={t("wardrobe.form.fit")} hint={<>{t("wardrobe.form.fitHint")} {origin("fit")}</>} options={fits.map((value) => ({ value, label: value }))} value={values.fit} onChange={(fit) => set({ fit })} maxLength={40} {...own} />}
      </div>
      <Section title={t("wardrobe.form.sections.look")} text={t("wardrobe.form.sections.lookText")}>
        <div className="flex items-center gap-3">
          <FabricSwatch color={values.color?.hex ?? null} secondaryColors={values.secondaryColors} printColors={values.printColors} pattern={values.pattern || null} className="size-14" />
          <p className="text-small text-muted">{t("wardrobe.colors.preview")}</p>
        </div>
        <ColorEditor value={values} onChange={set} hints={{ color: origin("color"), secondaryColors: origin("secondaryColors"), printColors: origin("printColors") }} />
        <SelectOrOwn label={t("wardrobe.form.pattern")} hint={<>{t("wardrobe.form.patternHint")} {origin("pattern")}</>} options={words("patterns", PATTERNS)} value={values.pattern} onChange={(pattern) => set({ pattern })} maxLength={40} {...own} />
        <Field label={t("wardrobe.form.lettering")} hint={origin("lettering")}>{text("lettering", 80, { placeholder: t("wardrobe.form.letteringExample") })}</Field>
      </Section>
      <Section title={t("wardrobe.form.sections.use")} text={t("wardrobe.form.sections.useText")}>
        <SelectOrOwn label={t("wardrobe.form.material")} hint={origin("material")} options={words("materials", MATERIALS)} value={values.material} onChange={(material) => set({ material })} maxLength={60} {...own} />
        <div className="grid grid-cols-2 items-start gap-3">
          <Field label={t("wardrobe.form.warmth")} hint={origin("warmth")}>{choose("warmth", steps("warmth"))}</Field>
          <Field label={t("wardrobe.form.formality")} hint={origin("formality")}>{choose("formality", steps("formality"))}</Field>
        </div>
        <Field label={t("wardrobe.form.waterproof")} hint={origin("waterproof")}>{choose("waterproof", [["true", t("wardrobe.form.yes")], ["false", t("wardrobe.form.no")]])}</Field>
        <fieldset>
          <legend className="text-small font-medium">{t("wardrobe.form.seasons")}</legend>
          <div className="grid grid-cols-2">
            {SEASONS.map((value) => (
              <label key={value} className="flex min-h-11 items-center gap-3">
                <input type="checkbox" checked={values.seasons.includes(value)} onChange={(e) => set({ seasons: SEASONS.filter((s) => (s === value ? e.target.checked : values.seasons.includes(s))) })} className="size-5 accent-primary" />{capitalized(wordFor(t, "seasons", value))}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t("wardrobe.form.style")} hint={t("wardrobe.form.styleHint")}>{text("styleTags", 400, { placeholder: t("wardrobe.form.styleExample") })}</Field>
      </Section>
      <Section title={t("wardrobe.form.sections.own")} text={t("wardrobe.form.sections.ownText")}>
        <Field label={t("wardrobe.form.detail")} hint={t("wardrobe.form.detailHint")}>{text("detail", 80, { placeholder: t("wardrobe.form.detailExample") })}</Field>
        <Field label={t("wardrobe.form.notes")} hint={t("wardrobe.form.notesHint")}><Area name="notes" maxLength={600} value={values.notes} placeholder={t("wardrobe.form.notesExample")} onChange={(e) => set({ notes: e.target.value })} /></Field>
        {shows("shopUrl") && <Field label={t("wardrobe.form.shopUrl")}><Input name="shopUrl" inputMode="url" autoCapitalize="none" maxLength={2000} value={values.shopUrl} onChange={(e) => set({ shopUrl: e.target.value })} /></Field>}
        <Field label={t("wardrobe.form.price")} hint={t("wardrobe.form.priceHint")}>{text("price", 20, { inputMode: "decimal" })}</Field>
        <label className="flex min-h-11 items-center gap-3"><input type="checkbox" checked={values.neverWear} onChange={(e) => set({ neverWear: e.target.checked })} className="size-5 accent-primary" />{t("wardrobe.form.neverWear")}</label>
      </Section>
    </div>
  );
}
