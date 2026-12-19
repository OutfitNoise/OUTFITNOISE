import { hexToLch, hueDistance, isNeutral } from "@/lib/domain/color";
import { OCCASIONS, type DayNeeds } from "@/lib/domain/day";
import type { PairBook } from "@/lib/domain/rules";
import { itemIn, lookKey, type Garment, type Look, type Slot } from "@/lib/domain/types";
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

export const SLOT_LABEL: Record<Slot, string> = {
  top: "Oberteil", mid: "Pullover", outer: "Jacke", bottom: "Hose", dress: "Kleid", shoes: "Schuhe", accessory: "Accessoire",
};

/** "Regenjacke, dunkelgrün": the given name wins, then type and colour. */
export function garmentLabel(g: Pick<Garment, "name" | "subcategory" | "colorName" | "category" | "layer">): string {
  if (g.name.trim()) return g.name.trim();
  const type = g.subcategory ?? { top: "Oberteil", pants: "Hose", skirt: "Rock", dress: "Kleid", outerwear: "Jacke", shoes: "Schuhe", accessory: "Accessoire" }[g.category];
  return g.colorName ? `${type}, ${g.colorName}` : type;
}

const GENDER: [RegExp, "m" | "f" | "n"][] = [
  [/(jacke|bluse|weste|hose|strickjacke|tunika)$/i, "f"],
  [/(mantel|blazer|pullover|parka|cardigan|trench|hoodie|anorak|rolli|sweater)$/i, "m"],
  [/(hemd|shirt|kleid|top|sakko|polo|oberteil)$/i, "n"],
];
/** "die Regenjacke", "den Mantel". Without a safe article the noun stands alone. Needs no more than the kind of garment. */
function withArticle(g: Garment, form: "nom" | "acc"): string {
  const full = g.subcategory ?? garmentLabel({ ...g, name: "", colorName: null });
  const noun = full.split(" ").at(-1)!;
  const gender = GENDER.find(([pattern]) => pattern.test(noun))?.[1];
  if (!gender) return full;
  return `${{ m: form === "acc" ? "den" : "der", f: "die", n: "das" }[gender]} ${noun}`;
}

const CERTAINTY = { confirmed: "von dir bestätigt", recognized: "auf dem Foto erkannt", estimated: "geschätzt" } as const;
const basis = (g: Garment, attribute: keyof Garment["provenance"]) => {
  const certainty = g.provenance[attribute];
  return certainty ? CERTAINTY[certainty] : "Herkunft unbekannt";
};

/** Whether the jacket may come off in a part of the day: dry, mild enough, and the rest is a complete look. */
export function outerOffParts(needs: DayNeeds, look: Look): DayPart[] {
  if (!needs.weather || !itemIn(look, "outer")) return [];
  return needs.weather.filter((p) => p.part !== "morning" && !p.rain && p.feels >= 15).map((p) => p.part);
}

export function explainLook(input: {
  look: Look;
  garments: ReadonlyMap<string, Garment>;
  needs: DayNeeds;
  pairs: PairBook;
  wornCombos: ReadonlyMap<string, number>;
  favoriteColors: string[];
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
    const why = morning.rain ? "Morgens regnet es" : `Morgens sind es ${Math.round(morning.temperature)}°`;
    hint = outerOff.includes("midday")
      ? `Morgens ${withArticle(outer, "acc")} überziehen, mittags reicht ${withArticle(inner, "nom")}.`
      : `${why}, mittags ${Math.round(midday.temperature)}°. Lass ${withArticle(outer, "acc")} an.`;
  } else if (needs.weather && needs.wet) {
    hint = "Heute kann es regnen. Dieser Look hat keine Jacke.";
  }

  if (needs.wet) {
    for (const g of [outer, shoes]) {
      if (g?.waterproof === true) reasons.push({ text: `${garmentLabel(g)}: wasserfest.`, basis: basis(g, "waterproof") });
      if (g?.waterproof === false) reasons.push({ text: `${garmentLabel(g)}: nicht wasserfest.`, basis: basis(g, "waterproof") });
    }
    const unknown = [outer, shoes].filter((g): g is Garment => g?.waterproof === null);
    for (const g of unknown) reasons.push({ text: `${garmentLabel(g)}: Regenschutz unbekannt.`, basis: "keine Angabe" });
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
        text: `${garmentLabel(a.g)} und ${garmentLabel(b.g)} greifen dieselbe Farbe auf.`,
        basis: `Farben ${basis(a.g, "color")} und ${basis(b.g, "color")}`,
      });
      break outerLoop;
    }
  }

  const occasion = needs.eveningOccasion
    ? `${OCCASIONS[needs.occasion].label} und abends ${OCCASIONS[needs.eveningOccasion].label}`
    : OCCASIONS[needs.occasion].label;
  const formal = look.map((w) => input.garments.get(w.itemId)!).filter((g) => g.category !== "accessory" && g.formality !== null);
  if (formal.length >= 3 && formal.every((g) => Math.abs(g.formality! - needs.formality) <= 1)) {
    reasons.push({ text: `Passt in der Förmlichkeit zu ${occasion}.`, basis: "Förmlichkeit der Teile" });
  }

  const worn = input.wornCombos.get(lookKey(look)) ?? 0;
  reasons.push(
    worn > 0
      ? { text: `So schon ${worn === 1 ? "einmal" : `${worn}-mal`} getragen.`, basis: "dein Trageverlauf" }
      : { text: "Diese Kombination steht noch nicht in deinem Trageverlauf.", basis: "dein Trageverlauf" },
  );

  let fitQuestion: FitQuestion | null = null;
  if (outer && inner) {
    const fact = pairs.relation(inner.id, outer.id);
    if (fact === "fits_over") {
      reasons.unshift({ text: `${garmentLabel(outer)} passt über ${garmentLabel(inner)}.`, basis: "von dir bestätigt" });
    } else if (get("mid")) {
      // Only a thick layer underneath makes the fit doubtful enough to ask.
      fitQuestion = { innerId: inner.id, outerId: outer.id, text: `Passt „${garmentLabel(outer)}“ bequem über „${garmentLabel(inner)}“?` };
    }
  }
  return { hint, reasons, fitQuestion, outerOff };
}

/** One confirmed difference for the swap tray, or an honest gap. Compares with the garment being replaced. */
export function differenceNote(option: Garment, current: Garment, needs: DayNeeds): string | null {
  if (needs.wet && option.waterproof === true) return "Wasserfest";
  if (needs.wet && option.waterproof === false) return "Nicht wasserfest";
  if (option.warmth !== null && current.warmth !== null && Math.abs(option.warmth - current.warmth) >= 2) {
    return option.warmth > current.warmth ? "Wärmer" : "Leichter";
  }
  if (option.formality !== null && current.formality !== null && Math.abs(option.formality - current.formality) >= 2) {
    return option.formality > current.formality ? "Förmlicher" : "Lässiger";
  }
  if (option.colorName && option.colorName !== current.colorName) return option.colorName[0].toLocaleUpperCase("de") + option.colorName.slice(1);
  return option.pattern && option.pattern !== current.pattern ? option.pattern : null;
}
