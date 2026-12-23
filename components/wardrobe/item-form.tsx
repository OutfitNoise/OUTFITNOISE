"use client";
import { useForm, useWatch } from "react-hook-form";
import { updateItemAction } from "@/app/actions/wardrobe";
import { Button, Field, Input, Message, Select, cn } from "@/components/ui";
import { useFormat, useT } from "@/i18n/client";
import type { Formatter } from "@/i18n/format";
import type { T } from "@/i18n/types";
import { CATEGORIES, categoryLabel, COLORS } from "@/lib/domain/labels";
import { parsePrice } from "@/lib/domain/price";
import { SEASONS, type Attribute, type ItemCategory } from "@/lib/domain/types";
import { capitalized, wordFor } from "@/lib/domain/words";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ItemEdit } from "@/lib/server/items";

const STEPS = [1, 2, 3, 4, 5] as const;
type Values = {
  name: string; category: ItemCategory; layer: string; subcategory: string; colorName: string; colorHex: string; pattern: string; material: string;
  warmth: string; formality: string; waterproof: string; length: string; seasons: string[]; styleTags: string; detail: string; lettering: string; brand: string; size: string; shopUrl: string; price: string; neverWear: boolean;
};
/** Colour, pattern and material appear as words of this language; the server finds the stored id again. */
const toValues = (t: T, format: Formatter, g: WardrobeItem): Values => ({
  name: g.name, category: g.category, layer: g.layer ?? "base", subcategory: g.subcategory ?? "", colorName: g.colorName ? wordFor(t, "colors", g.colorName) : "", colorHex: g.colorHex ?? "",
  pattern: g.pattern ? wordFor(t, "patterns", g.pattern) : "", material: g.material ? wordFor(t, "materials", g.material) : "", warmth: String(g.warmth ?? ""), formality: String(g.formality ?? ""),
  waterproof: g.waterproof === null ? "" : String(g.waterproof), length: g.length ?? "", seasons: g.seasons, styleTags: g.styleTags.join(", "),
  detail: g.detail ?? "", lettering: g.lettering ?? "", brand: g.brand ?? "", size: g.size ?? "", shopUrl: g.shopUrl ?? "", price: g.priceCents === null ? "" : format.number(g.priceCents / 100, { minimumFractionDigits: 2, useGrouping: false }), neverWear: g.neverWear,
});
const toEdit = (v: Values): ItemEdit => ({
  name: v.name, category: v.category, layer: v.category === "top" ? (v.layer as "base" | "mid") : null, subcategory: v.subcategory, colorName: v.colorName,
  colorHex: v.colorHex || null, pattern: v.pattern, material: v.material, warmth: v.warmth ? Number(v.warmth) : null, formality: v.formality ? Number(v.formality) : null,
  waterproof: v.waterproof === "" ? null : v.waterproof === "true", length: (v.length || null) as ItemEdit["length"], seasons: v.seasons as ItemEdit["seasons"],
  styleTags: v.styleTags.split(",").map((tag) => tag.trim()).filter(Boolean), detail: v.detail, lettering: v.lettering, brand: v.brand, size: v.size, shopUrl: v.shopUrl,
  priceCents: v.price.trim() ? parsePrice(v.price) : null, neverWear: v.neverWear,
});

export function ItemForm({ item, onSaved }: { item: WardrobeItem; onSaved: () => void }) {
  const t = useT();
  const format = useFormat();
  const { register, handleSubmit, control, setValue, setError, formState } = useForm<Values>({
    // A finished analysis fills the untouched fields and leaves everything typed alone.
    values: toValues(t, format, item), resetOptions: { keepDirtyValues: true },
  });
  const [category, colorName] = useWatch({ control, name: ["category", "colorName"] });
  const origin = (attribute: Attribute) => {
    const certainty = item.provenance[attribute];
    return t(`wardrobe.form.certainty.${certainty ?? "unknown"}`);
  };
  const submit = handleSubmit(async (values) => {
    const result = await updateItemAction(item.id, toEdit(values)).catch(() => ({ ok: false, text: t("common.offline.inputKept") }));
    if (result.ok) onSaved();
    else setError("root", { message: result.text });
  });
  const steps = (scale: "warmth" | "formality") => [<option key="" value="">{t("wardrobe.form.dontKnow")}</option>, ...STEPS.map((n) => <option key={n} value={n}>{n} · {t(`wardrobe.${scale}.${n}`)}</option>)];
  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label={t("wardrobe.form.name")} hint={t("wardrobe.form.nameHint")}><Input maxLength={80} {...register("name")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("wardrobe.form.category")}><Select {...register("category")}>{CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(t, c)}</option>)}</Select></Field>
        {category === "top"
          ? <Field label={t("wardrobe.form.layer")} hint={origin("layer")}><Select {...register("layer")}><option value="base">{t("wardrobe.form.base")}</option><option value="mid">{t("wardrobe.form.mid")}</option></Select></Field>
          : <Field label={t("wardrobe.form.length")} hint={origin("length")}><Select {...register("length")}><option value="">{t("wardrobe.form.dontKnow")}</option><option value="short">{t("wardrobe.form.short")}</option><option value="regular">{t("wardrobe.form.regular")}</option><option value="long">{t("wardrobe.form.long")}</option></Select></Field>}
      </div>
      <Field label={t("wardrobe.form.type")} hint={origin("subcategory")}><Input maxLength={60} placeholder={t("wardrobe.form.typeExample")} {...register("subcategory")} /></Field>
      <fieldset id="farbe">
        <legend className="mb-1 text-small font-medium">{t("wardrobe.form.color")}</legend>
        <div className="-m-1 flex flex-wrap">
          {COLORS.map(([id, hex]) => {
            const name = wordFor(t, "colors", id);
            return (
            <button key={id} type="button" aria-label={name} title={name} aria-pressed={colorName === name} onClick={() => { setValue("colorName", name, { shouldDirty: true }); setValue("colorHex", hex, { shouldDirty: true }); }} className="grid size-11 place-items-center">
              <span className={cn("size-8 rounded-[min(var(--radius-badge),0.75rem)] ring-1 ring-inset ring-control", colorName === name && "outline-3 outline-offset-2 outline-primary")} style={{ background: hex }} />
            </button>
            );
          })}
        </div>
        <input type="hidden" {...register("colorHex")} />
        <Input aria-label={t("wardrobe.form.colorName")} maxLength={40} className="mt-2" {...register("colorName")} />
        <span className="mt-1 block text-small text-muted">{origin("color")}</span>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("wardrobe.form.pattern")} hint={origin("pattern")}><Input maxLength={40} {...register("pattern")} /></Field>
        <Field label={t("wardrobe.form.material")} hint={origin("material")}><Input maxLength={60} {...register("material")} /></Field>
        <Field label={t("wardrobe.form.warmth")} hint={origin("warmth")}><Select {...register("warmth")}>{steps("warmth")}</Select></Field>
        <Field label={t("wardrobe.form.formality")} hint={origin("formality")}><Select {...register("formality")}>{steps("formality")}</Select></Field>
      </div>
      <Field label={t("wardrobe.form.waterproof")} hint={origin("waterproof")}><Select {...register("waterproof")}><option value="">{t("wardrobe.form.dontKnow")}</option><option value="true">{t("wardrobe.form.yes")}</option><option value="false">{t("wardrobe.form.no")}</option></Select></Field>
      <fieldset>
        <legend className="text-small font-medium">{t("wardrobe.form.seasons")}</legend>
        <div className="grid grid-cols-2">
          {SEASONS.map((value) => <label key={value} className="flex min-h-11 items-center gap-3"><input type="checkbox" value={value} className="size-5 accent-primary" {...register("seasons")} />{capitalized(wordFor(t, "seasons", value))}</label>)}
        </div>
      </fieldset>
      <Field label={t("wardrobe.form.detail")} hint={t("wardrobe.form.detailHint")}><Input maxLength={80} placeholder={t("wardrobe.form.detailExample")} {...register("detail")} /></Field>
      <Field label={t("wardrobe.form.lettering")} hint={origin("lettering")}><Input maxLength={80} placeholder={t("wardrobe.form.letteringExample")} {...register("lettering")} /></Field>
      <Field label={t("wardrobe.form.style")} hint={t("wardrobe.form.styleHint")}><Input {...register("styleTags")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("wardrobe.form.brand")}><Input maxLength={60} {...register("brand")} /></Field>
        <Field label={t("wardrobe.form.size")}><Input maxLength={20} {...register("size")} /></Field>
      </div>
      <Field label={t("wardrobe.form.shopUrl")}><Input inputMode="url" autoCapitalize="none" maxLength={2000} {...register("shopUrl")} /></Field>
      <Field label={t("wardrobe.form.price")} hint={t("wardrobe.form.priceHint")}><Input inputMode="decimal" {...register("price")} /></Field>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-primary" {...register("neverWear")} />{t("wardrobe.form.neverWear")}</label>
      {formState.errors.root && <Message tone="error">{formState.errors.root.message}</Message>}
      <Button type="submit" look="primary" size="tall" busy={formState.isSubmitting} className="w-full">{t("common.save")}</Button>
    </form>
  );
}
