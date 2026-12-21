"use client";
import { useForm, useWatch } from "react-hook-form";
import { updateItemAction } from "@/app/actions/wardrobe";
import { Button, Field, Input, Message, Select, cn } from "@/components/ui";
import { CATEGORIES, COLORS } from "@/lib/domain/labels";
import type { Attribute, ItemCategory } from "@/lib/domain/types";
import type { WardrobeItem } from "@/lib/server/wardrobe";
import type { ItemEdit } from "@/lib/server/items";

const CERTAINTY = { confirmed: "bestätigt", recognized: "erkannt", estimated: "geschätzt" } as const;
const SEASONS = [["frühling", "Frühling"], ["sommer", "Sommer"], ["herbst", "Herbst"], ["winter", "Winter"]] as const;
type Values = {
  name: string; category: ItemCategory; layer: string; subcategory: string; colorName: string; colorHex: string; pattern: string; material: string;
  warmth: string; formality: string; waterproof: string; length: string; seasons: string[]; styleTags: string; detail: string; lettering: string; brand: string; size: string; shopUrl: string; price: string; neverWear: boolean;
};
const toValues = (g: WardrobeItem): Values => ({
  name: g.name, category: g.category, layer: g.layer ?? "base", subcategory: g.subcategory ?? "", colorName: g.colorName ?? "", colorHex: g.colorHex ?? "",
  pattern: g.pattern ?? "", material: g.material ?? "", warmth: String(g.warmth ?? ""), formality: String(g.formality ?? ""),
  waterproof: g.waterproof === null ? "" : String(g.waterproof), length: g.length ?? "", seasons: g.seasons, styleTags: g.styleTags.join(", "),
  detail: g.detail ?? "", lettering: g.lettering ?? "", brand: g.brand ?? "", size: g.size ?? "", shopUrl: g.shopUrl ?? "", price: g.priceCents === null ? "" : (g.priceCents / 100).toFixed(2).replace(".", ","), neverWear: g.neverWear,
});
const toEdit = (v: Values): ItemEdit => ({
  name: v.name, category: v.category, layer: v.category === "top" ? (v.layer as "base" | "mid") : null, subcategory: v.subcategory, colorName: v.colorName,
  colorHex: v.colorHex || null, pattern: v.pattern, material: v.material, warmth: v.warmth ? Number(v.warmth) : null, formality: v.formality ? Number(v.formality) : null,
  waterproof: v.waterproof === "" ? null : v.waterproof === "true", length: (v.length || null) as ItemEdit["length"], seasons: v.seasons as ItemEdit["seasons"],
  styleTags: v.styleTags.split(",").map((t) => t.trim()).filter(Boolean), detail: v.detail, lettering: v.lettering, brand: v.brand, size: v.size, shopUrl: v.shopUrl,
  priceCents: v.price.trim() ? Math.round(Number(v.price.includes(",") ? v.price.replace(/\./g, "").replace(",", ".") : v.price) * 100) : null, neverWear: v.neverWear,
});

export function ItemForm({ item, onSaved }: { item: WardrobeItem; onSaved: () => void }) {
  const { register, handleSubmit, control, setValue, setError, formState } = useForm<Values>({
    // A finished analysis fills the untouched fields and leaves everything typed alone.
    values: toValues(item), resetOptions: { keepDirtyValues: true },
  });
  const [category, colorName] = useWatch({ control, name: ["category", "colorName"] });
  const origin = (attribute: Attribute) => {
    const certainty = item.provenance[attribute];
    return certainty ? CERTAINTY[certainty] : "unbekannt";
  };
  const submit = handleSubmit(async (values) => {
    const result = await updateItemAction(item.id, toEdit(values)).catch(() => ({ ok: false, text: "Keine Verbindung. Deine Eingaben stehen noch hier." }));
    if (result.ok) onSaved();
    else setError("root", { message: result.text });
  });
  const steps = (names: string[]) => [<option key="" value="">Weiß ich nicht</option>, ...names.map((n, i) => <option key={n} value={i + 1}>{i + 1} · {n}</option>)];
  return (
    <form onSubmit={submit} className="space-y-5">
      <Field label="Name" hint="Ohne Namen zeigen wir Art und Farbe."><Input maxLength={80} {...register("name")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Kategorie"><Select {...register("category")}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
        {category === "top"
          ? <Field label="Getragen als" hint={origin("layer")}><Select {...register("layer")}><option value="base">Direkt auf der Haut</option><option value="mid">Schicht darüber</option></Select></Field>
          : <Field label="Länge" hint={origin("length")}><Select {...register("length")}><option value="">Weiß ich nicht</option><option value="short">Kurz</option><option value="regular">Normal</option><option value="long">Lang</option></Select></Field>}
      </div>
      <Field label="Art" hint={origin("subcategory")}><Input maxLength={60} placeholder="zum Beispiel Regenjacke" {...register("subcategory")} /></Field>
      <fieldset id="farbe">
        <legend className="mb-1 text-small font-medium">Farbe</legend>
        <div className="-m-1 flex flex-wrap">
          {COLORS.map(([name, hex]) => (
            <button key={name} type="button" aria-label={name} title={name} aria-pressed={colorName === name} onClick={() => { setValue("colorName", name, { shouldDirty: true }); setValue("colorHex", hex, { shouldDirty: true }); }} className="grid size-11 place-items-center">
              <span className={cn("size-8 ring-1 ring-inset ring-control", colorName === name && "outline-3 outline-offset-2 outline-primary")} style={{ background: hex }} />
            </button>
          ))}
        </div>
        <input type="hidden" {...register("colorHex")} />
        <Input aria-label="Name der Farbe" maxLength={40} className="mt-2" {...register("colorName")} />
        <span className="mt-1 block text-small text-muted">{origin("color")}</span>
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Muster" hint={origin("pattern")}><Input maxLength={40} {...register("pattern")} /></Field>
        <Field label="Material" hint={origin("material")}><Input maxLength={60} {...register("material")} /></Field>
        <Field label="Wärme" hint={origin("warmth")}><Select {...register("warmth")}>{steps(["sehr leicht", "leicht", "mittel", "warm", "sehr warm"])}</Select></Field>
        <Field label="Förmlichkeit" hint={origin("formality")}><Select {...register("formality")}>{steps(["sportlich", "leger", "gepflegt", "förmlich", "festlich"])}</Select></Field>
      </div>
      <Field label="Hält Regen ab" hint={origin("waterproof")}><Select {...register("waterproof")}><option value="">Weiß ich nicht</option><option value="true">Ja</option><option value="false">Nein</option></Select></Field>
      <fieldset>
        <legend className="text-small font-medium">Jahreszeiten</legend>
        <div className="grid grid-cols-2">
          {SEASONS.map(([value, label]) => <label key={value} className="flex min-h-11 items-center gap-3"><input type="checkbox" value={value} className="size-5 accent-primary" {...register("seasons")} />{label}</label>)}
        </div>
      </fieldset>
      <Field label="Woran erkennst du es?" hint="Hilft bei Teilen, die fast gleich aussehen."><Input maxLength={80} placeholder="Rundhals · gerippter Saum" {...register("detail")} /></Field>
      <Field label="Schriftzug auf dem Teil" hint={origin("lettering")}><Input maxLength={80} placeholder="zum Beispiel Bandname" {...register("lettering")} /></Field>
      <Field label="Stil" hint="Mehrere mit Komma trennen."><Input {...register("styleTags")} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Marke"><Input maxLength={60} {...register("brand")} /></Field>
        <Field label="Größe"><Input maxLength={20} {...register("size")} /></Field>
      </div>
      <Field label="Link zum Shop"><Input inputMode="url" autoCapitalize="none" maxLength={2000} {...register("shopUrl")} /></Field>
      <Field label="Kaufpreis in €" hint="Was du bezahlt hast, für die Kosten pro Tragen. Freiwillig."><Input inputMode="decimal" {...register("price")} /></Field>
      <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 accent-primary" {...register("neverWear")} />Trage ich nie. Nicht mehr vorschlagen.</label>
      {formState.errors.root && <Message tone="error">{formState.errors.root.message}</Message>}
      <Button type="submit" look="primary" size="tall" busy={formState.isSubmitting} className="w-full">Speichern</Button>
    </form>
  );
}
