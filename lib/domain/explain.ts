import type { Locale } from "@/i18n/config";
import type { T } from "@/i18n/types";
import { hexToLch, hueDistance, isNeutral } from "@/lib/domain/color";
import { occasionLabel, type DayNeeds } from "@/lib/domain/day";
import { categoryLabel } from "@/lib/domain/labels";
import type { PairBook } from "@/lib/domain/rules";
import { itemIn, lookKey, type Garment, type Look, type Slot } from "@/lib/domain/types";
import { wordFor } from "@/lib/domain/words";
import type { DayPart } from "@/lib/domain/weather";

/** A sentence plus the facts it rests on. Nothing is said without a source in the data. */
export type Reason = { text: string; basis: string };
export type FitQuestion = { innerId: string; outerId: string; text: string };
export type LookNotes = {
  /** The one line under the collage. */
  hint: string | null;
  reasons: Reason[];
  /** Asked instead of claimed when nobody has confirmed that the jacket fits over the layer below. */
  fitQuestion: FitQuestion | null;
  /** Parts of the day in which the outer layer may come off. */
  outerOff: DayPart[];
};

export const slotLabel = (t: T, slot: Slot): string => t(`vocabulary.slots.${slot}`);

/** "Rain jacket, dark green": the given name wins, then type and colour. */
export function garmentLabel(t: T, g: Pick<Garment, "name" | "subcategory" | "colorName" | "category" | "layer">): string {
  if (g.name.trim()) return g.name.trim();
  const type = g.subcategory ?? categoryLabel(t, g.category);
  return g.colorName ? t("look.withColor", { type, color: wordFor(t, "colors", g.colorName) }) : type;
}

type Gender = "m" | "f" | "n";
const ANY: [RegExp, Gender][] = [[/./, "n"]];
/** Which article a noun takes. A language without genders accepts every noun. */
const GENDER: Record<Locale, [RegExp, Gender][]> = {
  en: ANY,
  de: [
    [/(jacke|bluse|weste|hose|strickjacke|tunika)$/i, "f"],
    [/(mantel|blazer|pullover|parka|cardigan|trench|hoodie|anorak|rolli|sweater)$/i, "m"],
    [/(hemd|shirt|kleid|top|sakko|polo|oberteil)$/i, "n"],
  ],
};
/** "die Regenjacke", "den Mantel", "the rain jacket". Without a safe article the noun stands alone. Needs no more than the kind of garment. */
function withArticle(t: T, g: Garment, form: "nom" | "acc"): string {
  const full = g.subcategory ?? categoryLabel(t, g.category);
  const noun = t.locale === "de" ? full.split(" ").at(-1)! : g.subcategory ? full : full.toLocaleLowerCase(t.locale);
  const gender = GENDER[t.locale].find(([pattern]) => pattern.test(noun))?.[1];
  return gender ? t(`look.article.${form}.${gender}`, { noun }) : full;
}

const basis = (t: T, g: Garment, attribute: keyof Garment["provenance"]) => t(`look.basis.${g.provenance[attribute] ?? "unknown"}`);

/** Whether the jacket may come off in a part of the day: dry, mild enough, and the rest is a complete look. */
export function outerOffParts(needs: DayNeeds, look: Look): DayPart[] {
  if (!needs.weather || !itemIn(look, "outer")) return [];
  return needs.weather.filter((p) => p.part !== "morning" && !p.rain && p.feels >= 15).map((p) => p.part);
}

export function explainLook(t: T, input: {
  look: Look;
  garments: ReadonlyMap<string, Garment>;
  needs: DayNeeds;
  pairs: PairBook;
  wornCombos: ReadonlyMap<string, number>;
  favoriteColors: string[];
  /** Celsius as the person reads it. */
  degrees?: (celsius: number) => number;
}): LookNotes {
  const { look, needs, pairs } = input;
  const get = (slot: Slot) => {
    const id = itemIn(look, slot);
    return id ? input.garments.get(id)! : null;
  };
  const outer = get("outer");
  const inner = get("mid") ?? get("top") ?? get("dress");
  const shoes = get("shoes");
  const outerOff = outerOffParts(needs, look);
  const reasons: Reason[] = [];

  let hint: string | null = null;
  if (outer && inner && needs.weather) {
    const [morning, midday] = needs.weather;
    const degrees = input.degrees ?? Math.round;
    const values = { morning: degrees(morning.temperature), midday: degrees(midday.temperature), outer: withArticle(t, outer, "acc") };
    hint = outerOff.includes("midday") ? t("look.hint.outerOff", { outer: values.outer, inner: withArticle(t, inner, "nom") })
      : morning.rain ? t("look.hint.rain", { midday: values.midday, outer: values.outer }) : t("look.hint.cool", values);
  } else if (needs.weather && needs.wet) {
    hint = t("look.hint.noOuter");
  }

  if (needs.wet) {
    for (const g of [outer, shoes]) {
      if (g?.waterproof === true) reasons.push({ text: t("look.reason.waterproof", { name: garmentLabel(t, g) }), basis: basis(t, g, "waterproof") });
      if (g?.waterproof === false) reasons.push({ text: t("look.reason.notWaterproof", { name: garmentLabel(t, g) }), basis: basis(t, g, "waterproof") });
    }
    const unknown = [outer, shoes].filter((g): g is Garment => g?.waterproof === null);
    for (const g of unknown) reasons.push({ text: t("look.reason.waterproofUnknown", { name: garmentLabel(t, g) }), basis: t("look.basis.noInformation") });
  }

  const colored = look
    .map((w) => input.garments.get(w.itemId)!)
    .filter((g) => g.colorHex && g.colorName)
    .map((g) => ({ g, lch: hexToLch(g.colorHex!) }));
  outerLoop: for (let i = 0; i < colored.length; i++) {
    for (let j = i + 1; j < colored.length; j++) {
      const [a, b] = [colored[i], colored[j]];
      if (isNeutral(a.lch) || isNeutral(b.lch) || hueDistance(a.lch, b.lch) > 25) continue;
      reasons.push({
        text: t("look.reason.sameColor", { first: garmentLabel(t, a.g), second: garmentLabel(t, b.g) }),
        basis: t("look.basis.colors", { first: basis(t, a.g, "color"), second: basis(t, b.g, "color") }),
      });
      break outerLoop;
    }
  }

  const occasion = needs.eveningOccasion
    ? t("look.reason.dayAndEvening", { day: occasionLabel(t, needs.occasion), evening: occasionLabel(t, needs.eveningOccasion) })
    : occasionLabel(t, needs.occasion);
  const formal = look.map((w) => input.garments.get(w.itemId)!).filter((g) => g.category !== "accessory" && g.formality !== null);
  if (formal.length >= 3 && formal.every((g) => Math.abs(g.formality! - needs.formality) <= 1)) {
    reasons.push({ text: t("look.reason.formality", { occasion }), basis: t("look.basis.formality") });
  }

  const worn = input.wornCombos.get(lookKey(look)) ?? 0;
  reasons.push(
    worn > 0
      ? { text: t("look.reason.worn", { count: worn }), basis: t("look.basis.history") }
      : { text: t("look.reason.notWorn"), basis: t("look.basis.history") },
  );

  let fitQuestion: FitQuestion | null = null;
  if (outer && inner) {
    const fact = pairs.relation(inner.id, outer.id);
    if (fact === "fits_over") {
      reasons.unshift({ text: t("look.reason.fitsOver", { outer: garmentLabel(t, outer), inner: garmentLabel(t, inner) }), basis: t("look.basis.confirmed") });
    } else if (get("mid")) {
      // Only a thick layer underneath makes the fit doubtful enough to ask.
      fitQuestion = { innerId: inner.id, outerId: outer.id, text: t("look.fitQuestion", { outer: garmentLabel(t, outer), inner: garmentLabel(t, inner) }) };
    }
  }
  return { hint, reasons, fitQuestion, outerOff };
}

/** One confirmed difference for the swap tray, or an honest gap. Compares with the garment being replaced. */
export function differenceNote(t: T, option: Garment, current: Garment, needs: DayNeeds): string | null {
  if (needs.wet && option.waterproof === true) return t("look.difference.waterproof");
  if (needs.wet && option.waterproof === false) return t("look.difference.notWaterproof");
  if (option.warmth !== null && current.warmth !== null && Math.abs(option.warmth - current.warmth) >= 2) {
    return option.warmth > current.warmth ? t("look.difference.warmer") : t("look.difference.lighter");
  }
  if (option.formality !== null && current.formality !== null && Math.abs(option.formality - current.formality) >= 2) {
    return option.formality > current.formality ? t("look.difference.moreFormal") : t("look.difference.moreCasual");
  }
  if (option.colorName && option.colorName !== current.colorName) {
    const word = wordFor(t, "colors", option.colorName);
    return word[0].toLocaleUpperCase(t.locale) + word.slice(1);
  }
  return option.pattern && option.pattern !== current.pattern ? wordFor(t, "patterns", option.pattern) : null;
}
