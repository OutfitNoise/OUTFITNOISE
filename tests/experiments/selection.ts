/** Compares ways to choose on the same synthetic wardrobe and the same days. No real person is involved. */
import { contrastOf, hexToLch } from "@/lib/domain/color";
import { planDay, type DayNeeds, type OccasionId } from "@/lib/domain/day";
import { lookDistance } from "@/lib/domain/rules";
import { scoreWarmth, type Taste } from "@/lib/domain/score";
import { repair, suggest, type SearchInput } from "@/lib/domain/search";
import type { Garment, Look } from "@/lib/domain/types";
import { createWardrobe } from "../../demo/wardrobe";

const neutral: Taste = { contrast: 0, favoriteColors: [], styleTags: [], learned: new Map() };
const wardrobe = (count: number): Garment[] =>
  createWardrobe(count, 7).map((g) => ({ ...g, id: g.key, availability: "available", wearCount: 0, lastWornOn: null }));

function random(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
export function days(count: number, seed = 11): DayNeeds[] {
  const r = random(seed);
  const occasions: OccasionId[] = ["casual", "work", "client", "culture", "dinner"];
  return Array.from({ length: count }, () => {
    const morning = Math.round(r() * 24 - 2), midday = morning + Math.round(r() * 12), rain = r() < 0.4;
    return planDay({
      occasion: occasions[Math.floor(r() * occasions.length)], eveningOccasion: r() < 0.4 ? "culture" : null, commute: r() < 0.5 ? "bike" : "transit",
      weather: ([["morning", morning], ["midday", midday], ["evening", morning + 3]] as const).map(([part, t]) => ({ part, feels: t, temperature: t, rain: rain && part !== "midday", windy: false })),
    });
  });
}
const input = (garments: Garment[], needs: DayNeeds, taste: Taste): SearchInput => ({
  garments, needs, taste, restrictions: { neverTerms: [], excludedToday: new Set(), pairs: [] },
  history: { today: "2026-03-10", wornCombos: new Map(), verdicts: new Map() },
});
/** Mean lightness and colour distance between the big pieces, shoes included. */
export function contrastIn(look: Look, byId: Map<string, Garment>): number {
  const colors = look.filter((w) => w.slot !== "accessory").map((w) => byId.get(w.itemId)!.colorHex).filter((c) => c !== null).map(hexToLch);
  let sum = 0, n = 0;
  for (let i = 0; i < colors.length; i++) for (let j = i + 1; j < colors.length; j++) { sum += contrastOf(colors[i], colors[j]); n++; }
  return n ? sum / n : 0;
}

/** Same wardrobe, weather and occasion; only the style profile changes hands. */
export function swappedProfiles(count: number) {
  const garments = wardrobe(200);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const result = { days: count, bothPossible: 0, contrastLoverGotMoreContrast: 0, sameFavourite: 0, meanContrast: { contrasts: 0, toneInTone: 0 } };
  for (const needs of days(count)) {
    const [bold, quiet] = [2, -2].map((contrast) => suggest(input(garments, needs, { ...neutral, contrast })).suggestions[0]?.look);
    if (!bold || !quiet) continue;
    result.bothPossible++;
    const [b, q] = [contrastIn(bold, byId), contrastIn(quiet, byId)];
    result.meanContrast.contrasts += b / count;
    result.meanContrast.toneInTone += q / count;
    if (b > q) result.contrastLoverGotMoreContrast++;
    if (lookDistance(bold, quiet) === 0) result.sameFavourite++;
  }
  return result;
}

type Row = { accepted: number; swaps: number; warmthGap: number; diversity: number; garmentsUsed: number; msP50: number; msP95: number };
/**
 * A simulated person likes tone in tone, owns three favourite colours and takes a look when its contrast is low and
 * one favourite colour is in it. The profile knows both wishes, so this shows that they arrive, not that they are right.
 */
export function compareOn(count: number, size = 200): { rules: Row; personal: Row } {
  const garments = wardrobe(size);
  const byId = new Map(garments.map((g) => [g.id, g]));
  const favoriteColors = ["dunkelblau", "grau", "camel"];
  const likes = (look: Look) => contrastIn(look, byId) < 0.35 && look.some((w) => favoriteColors.includes(byId.get(w.itemId)!.colorName?.toLocaleLowerCase("de") ?? ""));
  const run = (taste: Taste): Row => {
    const row: Row = { accepted: 0, swaps: 0, warmthGap: 0, diversity: 0, garmentsUsed: 0, msP50: 0, msP95: 0 };
    const used = new Set<string>(), times: number[] = [];
    for (const needs of days(count, 23)) {
      const problem = input(garments, needs, taste);
      const start = performance.now();
      const { suggestions } = suggest(problem);
      times.push(performance.now() - start);
      const looks = suggestions.map((s) => s.look);
      if (looks.length === 0) continue;
      if (looks.some(likes)) row.accepted++;
      else {
        // Best replacement, one garment after the other, at most five taps.
        let look = looks[0], taps = 0;
        while (taps < 5 && !likes(look)) {
          const next = repair(problem, look, look[taps % look.length].itemId);
          taps++;
          if (next.kind === "replace") look = next.look;
        }
        row.swaps += taps;
      }
      row.warmthGap -= scoreWarmth(needs, looks[0], byId) / count;
      for (let i = 0; i < looks.length; i++) for (let j = i + 1; j < looks.length; j++) row.diversity += lookDistance(looks[i], looks[j]) / 3 / count;
      for (const w of looks[0]) used.add(w.itemId);
    }
    times.sort((x, y) => x - y);
    return { ...row, swaps: row.swaps / count, garmentsUsed: used.size, msP50: times[Math.floor(times.length / 2)], msP95: times[Math.floor(times.length * 0.95)] };
  };
  return { rules: run(neutral), personal: run({ ...neutral, contrast: -2, favoriteColors }) };
}
