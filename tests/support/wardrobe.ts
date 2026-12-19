import { planDay, type DayNeeds } from "@/lib/domain/day";
import type { SearchInput } from "@/lib/domain/search";
import type { Garment } from "@/lib/domain/types";
import type { DayWeather } from "@/lib/domain/weather";

export function garment(id: string, category: Garment["category"], extra: Partial<Garment> = {}): Garment {
  return {
    id, name: id, category, layer: category === "top" ? "base" : null, subcategory: null, colorName: null,
    colorHex: null, pattern: null, material: null, warmth: null, formality: null, waterproof: null, length: null,
    seasons: [], styleTags: [], provenance: {}, availability: "available", neverWear: false, wearCount: 0,
    lastWornOn: null, ...extra,
  };
}

/** The 07:12 morning: 6° and rain, 19° at noon, dry evening. */
export const RAINY_MORNING: DayWeather = [
  { part: "morning", feels: 4, temperature: 6, rain: true, windy: false },
  { part: "midday", feels: 19, temperature: 19, rain: false, windy: false },
  { part: "evening", feels: 13, temperature: 14, rain: false, windy: false },
];

export const clientDay: DayNeeds = planDay({
  occasion: "client", eveningOccasion: "culture", commute: "bike", weather: RAINY_MORNING,
});

export function input(garments: Garment[], extra: Partial<SearchInput> = {}): SearchInput {
  return {
    garments,
    restrictions: { neverTerms: [], excludedToday: new Set(), pairs: [] },
    needs: clientDay,
    taste: { contrast: 0, favoriteColors: [], styleTags: [], learned: new Map() },
    history: { today: "2026-03-10", wornCombos: new Map(), verdicts: new Map() },
    ...extra,
  };
}
