/**
 * Synthetic demo wardrobe. Nothing here is a real person's clothing: every item carries `synthetic: true`
 * and every photo is drawn by demo/render.ts. The first 24 items are hand-written for the 07:12 morning,
 * the rest is generated deterministically from `seed`.
 */
import { readFileSync } from "node:fs";
import type { Attribute, Certainty, Garment, Provenance, SecondaryColor } from "@/lib/domain/types";

export type Kind =
  | "tshirt" | "hemd" | "bluse" | "rundhals" | "rollkragen" | "cardigan"
  | "hose" | "jeans" | "weite-hose" | "rock-kurz" | "rock-lang" | "kleid"
  | "regenjacke" | "mantel" | "blazer" | "feldjacke"
  | "sneaker" | "chelsea" | "lederschuh" | "tasche" | "schal" | "guertel";
export type PatternName = "Uni" | "Streifen" | "Karo" | "Blumen";
export type Texture = "glatt" | "strick" | "wolle" | "denim" | "leder" | "nylon" | "leinen" | "cord";
export type Scene = "wand" | "boden" | "bett";

/** Everything the renderer needs. Colours are fabric colours as they are, before the photo light is applied. */
export type PhotoParams = {
  kind: Kind;
  color: string;
  color2: string | null;
  color3: string | null;
  pattern: PatternName;
  patternScale: number;
  /** Degrees. 0 = vertical stripes, 90 = horizontal stripes. */
  patternAngle: number;
  texture: Texture;
  /** Small shape switches such as "rib-hem" or "brogue". Unknown flags are ignored. */
  flags: string[];
  variant: number;
  scene: Scene;
  sceneColor: string;
  sceneColor2: string;
  /** 0.4 = badly lit, 1 = normal. */
  light: number;
  /** -1 light from the left, +1 from the right. */
  lightX: number;
  /** -1 cold, +1 warm. */
  warm: number;
  rotation: number;
  scale: number;
  dx: number;
  dy: number;
  noise: number;
  seed: number;
};

export type DemoItem = Omit<Garment, "id" | "wearCount" | "lastWornOn" | "availability"> & {
  key: string;
  synthetic: true;
  detail: string;
  secondaryColors: SecondaryColor[];
  priceCents: number | null;
  photo: PhotoParams;
};

/** Rough real size in cm (width x height) for plausible proportions in collages. */
export const KIND_CM: Record<Kind, { w: number; h: number }> = {
  tshirt: { w: 62, h: 70 }, hemd: { w: 66, h: 78 }, bluse: { w: 64, h: 70 }, rundhals: { w: 74, h: 66 },
  rollkragen: { w: 74, h: 72 }, cardigan: { w: 76, h: 70 }, hose: { w: 48, h: 108 }, jeans: { w: 46, h: 108 },
  "weite-hose": { w: 58, h: 108 }, "rock-kurz": { w: 44, h: 48 }, "rock-lang": { w: 52, h: 85 }, kleid: { w: 60, h: 105 },
  regenjacke: { w: 78, h: 68 }, mantel: { w: 82, h: 110 }, blazer: { w: 66, h: 74 }, feldjacke: { w: 78, h: 78 },
  sneaker: { w: 42, h: 17 }, chelsea: { w: 40, h: 24 }, lederschuh: { w: 40, h: 14 }, tasche: { w: 34, h: 28 },
  schal: { w: 26, h: 170 }, guertel: { w: 100, h: 4 },
};

// ---------------------------------------------------------------- random

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
type Rng = ReturnType<typeof mulberry32> & { _?: never };
const between = (r: Rng, a: number, b: number) => a + (b - a) * r();
const intBetween = (r: Rng, a: number, b: number) => Math.floor(between(r, a, b + 1));
const pick = <T,>(r: Rng, list: readonly T[]): T => list[Math.floor(r() * list.length)];
const chance = (r: Rng, p: number) => r() < p;
function weighted<T>(r: Rng, list: readonly (readonly [T, number])[]): T {
  const total = list.reduce((n, [, w]) => n + w, 0);
  let x = r() * total;
  for (const [v, w] of list) if ((x -= w) < 0) return v;
  return list[list.length - 1][0];
}
function shuffle<T>(r: Rng, list: T[]): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------------------------- colours

type Colour = { name: string; hex: string; adj: string; fixed?: boolean };
const col = (name: string, hex: string, adj = name, fixed = false): Colour => ({ name, hex, adj, fixed });
const COLOUR = {
  schwarz: col("schwarz", "#1E1E21"), anthrazit: col("anthrazit", "#3B3E43", "anthrazitfarben"),
  grau: col("grau", "#85888C"), hellgrau: col("hellgrau", "#C3C5C6"), weiss: col("weiß", "#F3F1EC"),
  offwhite: col("off-white", "#E8E2D2", "off-white", true), creme: col("creme", "#EDE3CC", "cremefarben"),
  beige: col("beige", "#CDBA97", "beige", true), sand: col("sand", "#D8C6A2", "sandfarben"),
  camel: col("camel", "#B58B5A", "camelfarben"), braun: col("braun", "#6A4A33"), dunkelbraun: col("dunkelbraun", "#43301F"),
  cognac: col("cognac", "#9A5B2E", "cognacfarben"), dunkelblau: col("dunkelblau", "#1F2D4A"),
  marine: col("marineblau", "#1B2A49"), blau: col("blau", "#3F62A0"), hellblau: col("hellblau", "#A9C2DC"),
  indigo: col("indigo", "#33466B", "indigoblau"), jeansblau: col("jeansblau", "#4C6A92"),
  dunkelgruen: col("dunkelgrün", "#24412E"), olivgruen: col("olivgrün", "#5E6038"), gruen: col("grün", "#3D7A4F"),
  khaki: col("khaki", "#8F8454", "khaki", true), bordeaux: col("bordeaux", "#6D1F2E", "bordeaux", true),
  rot: col("rot", "#B32A2A"), rost: col("rostrot", "#A8532B"), senf: col("senfgelb", "#C9A02C"),
  rosa: col("rosa", "#D9A3A8", "rosa", true), altrosa: col("altrosa", "#C48B8F", "altrosa", true),
  lila: col("lila", "#6E4E7E", "lila", true), petrol: col("petrol", "#1E5B66", "petrol", true),
} satisfies Record<string, Colour>;
type ColourKey = keyof typeof COLOUR;

function jitterHex(hex: string, r: Rng, amount: number): string {
  const n = [1, 3, 5].map((o) => {
    const v = parseInt(hex.slice(o, o + 2), 16) + Math.round(between(r, -amount, amount));
    return Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
  });
  return `#${n.join("")}`;
}

// ---------------------------------------------------------------- kind specs

type Form = { material: string; noun: string; sub: string; texture: Texture; warmth: [number, number]; formality: [number, number]; weight?: number };
type KindSpec = {
  category: Garment["category"];
  layer: Garment["layer"];
  gender: "m" | "f" | "n" | "p";
  share: number;
  forms: Form[];
  colours: readonly (readonly [ColourKey, number])[];
  details: string[];
  flagsFor?: (detail: string) => string[];
  length: Garment["length"] | "var";
  waterproof: "none" | "outer" | "shoe" | "bag";
  price: [number, number];
  seasons: string[][];
  tags: string[];
  patterns: readonly (readonly [PatternName, number])[];
  scenes: readonly (readonly [Scene, number])[];
};

const UNI = [["Uni", 100]] as const;
const CLOTH_PATTERNS = [["Uni", 72], ["Streifen", 17], ["Karo", 7], ["Blumen", 4]] as const;
const SPRING_SUMMER = ["frühling", "sommer"], ALL_YEAR = ["frühling", "sommer", "herbst", "winter"], AUTUMN_WINTER = ["herbst", "winter"], MID_SEASON = ["frühling", "herbst"];

const TOP_COLOURS = [["weiss", 14], ["hellblau", 6], ["creme", 5], ["hellgrau", 7], ["grau", 7], ["schwarz", 9], ["rosa", 4], ["blau", 5], ["senf", 3], ["olivgruen", 3], ["bordeaux", 3], ["dunkelblau", 7], ["offwhite", 5], ["altrosa", 3], ["gruen", 2], ["rot", 2]] as const;
const MID_COLOURS = [["schwarz", 16], ["grau", 12], ["anthrazit", 8], ["dunkelblau", 10], ["offwhite", 7], ["camel", 5], ["bordeaux", 4], ["dunkelgruen", 5], ["braun", 4], ["senf", 3], ["rost", 3], ["creme", 5], ["petrol", 2], ["lila", 1]] as const;
const PANTS_COLOURS = [["dunkelblau", 14], ["schwarz", 13], ["grau", 9], ["anthrazit", 9], ["beige", 10], ["braun", 5], ["olivgruen", 5], ["creme", 4], ["khaki", 4], ["camel", 3], ["marine", 6]] as const;
const OUTER_COLOURS = [["schwarz", 12], ["dunkelblau", 12], ["grau", 9], ["camel", 8], ["olivgruen", 8], ["dunkelgruen", 7], ["beige", 7], ["braun", 5], ["bordeaux", 3], ["anthrazit", 7], ["marine", 6], ["khaki", 4]] as const;
const SHOE_COLOURS = [["schwarz", 18], ["braun", 11], ["dunkelbraun", 8], ["weiss", 14], ["grau", 5], ["dunkelblau", 4], ["cognac", 8], ["bordeaux", 3], ["offwhite", 6], ["beige", 3]] as const;
const ACC_COLOURS = [["schwarz", 10], ["braun", 8], ["cognac", 8], ["dunkelgruen", 5], ["dunkelblau", 7], ["bordeaux", 5], ["grau", 6], ["senf", 3], ["creme", 4], ["rost", 3], ["petrol", 2]] as const;
const SKIRT_COLOURS = [["schwarz", 12], ["dunkelblau", 8], ["bordeaux", 7], ["grau", 8], ["camel", 6], ["olivgruen", 5], ["creme", 6], ["rosa", 3], ["jeansblau", 4], ["dunkelgruen", 4]] as const;

const SPECS: Record<Kind, KindSpec> = {
  tshirt: {
    category: "top", layer: "base", gender: "n", share: 0.09, length: null, waterproof: "none", price: [1500, 4500],
    forms: [
      { material: "Baumwolle", noun: "T-Shirt", sub: "T-Shirt", texture: "glatt", warmth: [1, 1], formality: [1, 2], weight: 6 },
      { material: "Leinen", noun: "Leinen-T-Shirt", sub: "T-Shirt", texture: "leinen", warmth: [1, 1], formality: [2, 2], weight: 1 },
      { material: "Mischgewebe", noun: "Basic-Shirt", sub: "T-Shirt", texture: "glatt", warmth: [1, 1], formality: [1, 2], weight: 2 },
    ],
    colours: TOP_COLOURS, details: ["Rundhals · schmaler Kragen", "Rundhals · Brusttasche", "Rundhals · Saumschlitz", "Rundhals · Langarm", "Rundhals · gerader Saum"],
    flagsFor: (d) => (d.includes("Langarm") ? ["long"] : d.includes("Brusttasche") ? ["pocket"] : []),
    seasons: [SPRING_SUMMER, ALL_YEAR], tags: ["casual", "minimalistisch", "sportlich"], patterns: CLOTH_PATTERNS, scenes: [["boden", 4], ["bett", 5], ["wand", 2]],
  },
  hemd: {
    category: "top", layer: "base", gender: "n", share: 0.06, length: null, waterproof: "none", price: [3500, 11000],
    forms: [
      { material: "Baumwolle", noun: "Hemd", sub: "Hemd", texture: "glatt", warmth: [1, 2], formality: [3, 5], weight: 6 },
      { material: "Leinen", noun: "Leinenhemd", sub: "Hemd", texture: "leinen", warmth: [1, 1], formality: [2, 3], weight: 2 },
      { material: "Flanell", noun: "Flanellhemd", sub: "Hemd", texture: "wolle", warmth: [2, 3], formality: [2, 3], weight: 1 },
    ],
    colours: TOP_COLOURS, details: ["Kentkragen · Brusttasche", "Kentkragen · verdeckte Knopfleiste", "Button-down-Kragen", "Haifischkragen · Manschetten", "Kentkragen · lange Ärmel"],
    flagsFor: (d) => (d.includes("Brusttasche") ? ["pocket"] : d.includes("verdeckte") ? ["hidden-placket"] : []),
    seasons: [ALL_YEAR, MID_SEASON], tags: ["klassisch", "business", "elegant"], patterns: [["Uni", 62], ["Streifen", 22], ["Karo", 14], ["Blumen", 2]], scenes: [["wand", 6], ["bett", 3], ["boden", 1]],
  },
  bluse: {
    category: "top", layer: "base", gender: "f", share: 0.04, length: null, waterproof: "none", price: [2900, 9500],
    forms: [
      { material: "Viskose", noun: "Bluse", sub: "Bluse", texture: "glatt", warmth: [1, 1], formality: [3, 4], weight: 4 },
      { material: "Seide", noun: "Seidenbluse", sub: "Bluse", texture: "glatt", warmth: [1, 1], formality: [4, 4], weight: 1 },
      { material: "Baumwolle", noun: "Baumwollbluse", sub: "Bluse", texture: "glatt", warmth: [1, 1], formality: [3, 3], weight: 2 },
    ],
    colours: TOP_COLOURS, details: ["V-Ausschnitt · Rüschen", "V-Ausschnitt · weiter Ärmel", "Knopfleiste · Bündchen", "V-Ausschnitt · gerafft"],
    seasons: [SPRING_SUMMER, MID_SEASON], tags: ["elegant", "romantisch", "business"], patterns: [["Uni", 62], ["Streifen", 12], ["Karo", 6], ["Blumen", 20]], scenes: [["wand", 4], ["bett", 5], ["boden", 1]],
  },
  rundhals: {
    category: "top", layer: "mid", gender: "m", share: 0.085, length: null, waterproof: "none", price: [3500, 14000],
    forms: [
      { material: "Merinowolle", noun: "Feinstrickpullover", sub: "Pullover", texture: "strick", warmth: [2, 3], formality: [3, 4], weight: 4 },
      { material: "Wolle", noun: "Wollpullover", sub: "Pullover", texture: "strick", warmth: [3, 4], formality: [2, 3], weight: 4 },
      { material: "Baumwolle", noun: "Baumwollpullover", sub: "Pullover", texture: "strick", warmth: [2, 2], formality: [2, 3], weight: 3 },
      { material: "Kaschmir", noun: "Kaschmirpullover", sub: "Pullover", texture: "strick", warmth: [3, 3], formality: [3, 4], weight: 1 },
    ],
    colours: MID_COLOURS, details: ["Rundhals · gerippter Saum", "Rundhals · glatter Saum", "Rundhals · Zopfmuster", "Rundhals · Ellbogenpatches", "Rundhals · Seitenschlitze", "Rundhals · Raglanärmel"],
    flagsFor: (d) => [d.includes("gerippter") ? "rib-hem" : d.includes("glatter") ? "smooth-hem" : "", d.includes("Zopf") ? "cable" : "", d.includes("patches") ? "patches" : "", d.includes("schlitze") ? "slits" : "", d.includes("Raglan") ? "raglan" : ""].filter(Boolean),
    seasons: [AUTUMN_WINTER, MID_SEASON], tags: ["klassisch", "casual", "minimalistisch"], patterns: [["Uni", 82], ["Streifen", 14], ["Karo", 4]], scenes: [["bett", 5], ["boden", 4], ["wand", 1]],
  },
  rollkragen: {
    category: "top", layer: "mid", gender: "m", share: 0.04, length: null, waterproof: "none", price: [3900, 15000],
    forms: [
      { material: "Merinowolle", noun: "Rollkragenpullover", sub: "Rollkragenpullover", texture: "strick", warmth: [3, 3], formality: [3, 4], weight: 3 },
      { material: "Wolle", noun: "Strick-Rollkragenpullover", sub: "Rollkragenpullover", texture: "strick", warmth: [3, 4], formality: [2, 3], weight: 3 },
      { material: "Baumwolle", noun: "Rollkragenshirt", sub: "Rollkragenpullover", texture: "strick", warmth: [2, 2], formality: [2, 3], weight: 1 },
    ],
    colours: MID_COLOURS, details: ["Rollkragen · gerippter Saum", "Rollkragen · Raglanärmel", "Rollkragen · glatter Saum", "Rollkragen · Zopfmuster"],
    flagsFor: (d) => [d.includes("gerippter") ? "rib-hem" : "", d.includes("Zopf") ? "cable" : "", d.includes("Raglan") ? "raglan" : ""].filter(Boolean),
    seasons: [AUTUMN_WINTER], tags: ["klassisch", "minimalistisch", "elegant"], patterns: [["Uni", 90], ["Streifen", 10]], scenes: [["bett", 5], ["boden", 4], ["wand", 1]],
  },
  cardigan: {
    category: "top", layer: "mid", gender: "m", share: 0.045, length: null, waterproof: "none", price: [4500, 16000],
    forms: [
      { material: "Wolle", noun: "Strickcardigan", sub: "Cardigan", texture: "strick", warmth: [3, 3], formality: [2, 3], weight: 3 },
      { material: "Baumwolle", noun: "Baumwollcardigan", sub: "Cardigan", texture: "strick", warmth: [2, 2], formality: [2, 3], weight: 2 },
      { material: "Merinowolle", noun: "Feinstrick-Cardigan", sub: "Cardigan", texture: "strick", warmth: [2, 3], formality: [3, 4], weight: 2 },
    ],
    colours: MID_COLOURS, details: ["V-Ausschnitt · Knopfleiste", "V-Ausschnitt · Taschen", "V-Ausschnitt · Lederknöpfe", "V-Ausschnitt · Zopfmuster"],
    flagsFor: (d) => [d.includes("Taschen") ? "pockets" : "", d.includes("Zopf") ? "cable" : ""].filter(Boolean),
    seasons: [AUTUMN_WINTER, MID_SEASON], tags: ["klassisch", "casual", "rustikal"], patterns: [["Uni", 86], ["Streifen", 8], ["Karo", 6]], scenes: [["bett", 5], ["boden", 4], ["wand", 1]],
  },
  hose: {
    category: "pants", layer: null, gender: "f", share: 0.08, length: "regular", waterproof: "none", price: [4500, 17000],
    forms: [
      { material: "Wolle", noun: "Wollhose", sub: "Stoffhose", texture: "wolle", warmth: [2, 3], formality: [4, 5], weight: 3 },
      { material: "Baumwolle", noun: "Chinohose", sub: "Chino", texture: "glatt", warmth: [2, 2], formality: [2, 3], weight: 5 },
      { material: "Leinen", noun: "Leinenhose", sub: "Leinenhose", texture: "leinen", warmth: [1, 1], formality: [2, 3], weight: 1 },
      { material: "Cord", noun: "Cordhose", sub: "Cordhose", texture: "cord", warmth: [3, 3], formality: [2, 3], weight: 1 },
      { material: "Mischgewebe", noun: "Anzughose", sub: "Anzughose", texture: "wolle", warmth: [2, 3], formality: [4, 5], weight: 2 },
    ],
    colours: PANTS_COLOURS, details: ["Bundfalte · Gürtelschlaufen", "glatter Bund · schräge Taschen", "Umschlag · Gürtelschlaufen", "Bundfalte · Umschlag", "Gummizug hinten"],
    flagsFor: (d) => [d.includes("Bundfalte") ? "pleats" : "", d.includes("Umschlag") ? "cuffs" : "", d.includes("Gürtelschlaufen") ? "belt-loops" : ""].filter(Boolean),
    seasons: [ALL_YEAR, MID_SEASON, AUTUMN_WINTER], tags: ["klassisch", "business", "casual"], patterns: [["Uni", 90], ["Streifen", 6], ["Karo", 4]], scenes: [["boden", 5], ["bett", 5]],
  },
  jeans: {
    category: "pants", layer: null, gender: "f", share: 0.06, length: "regular", waterproof: "none", price: [5900, 14900],
    forms: [{ material: "Denim", noun: "Jeans", sub: "Jeans", texture: "denim", warmth: [2, 2], formality: [1, 2] }],
    colours: [["indigo", 12], ["jeansblau", 12], ["schwarz", 9], ["grau", 6], ["hellblau", 5], ["anthrazit", 5]],
    details: ["fünf Taschen · gerade", "fünf Taschen · schmal", "fünf Taschen · helle Waschung", "fünf Taschen · Used-Look"],
    flagsFor: (d) => (d.includes("helle") || d.includes("Used") ? ["faded"] : []),
    seasons: [ALL_YEAR], tags: ["casual", "urban", "sportlich"], patterns: UNI, scenes: [["boden", 5], ["bett", 5]],
  },
  "weite-hose": {
    category: "pants", layer: null, gender: "f", share: 0.04, length: "regular", waterproof: "none", price: [4900, 15900],
    forms: [
      { material: "Viskose", noun: "Weite Hose", sub: "Weite Hose", texture: "glatt", warmth: [1, 2], formality: [3, 4], weight: 2 },
      { material: "Leinen", noun: "Weite Leinenhose", sub: "Weite Hose", texture: "leinen", warmth: [1, 1], formality: [2, 3], weight: 2 },
      { material: "Wolle", noun: "Weite Wollhose", sub: "Weite Hose", texture: "wolle", warmth: [2, 3], formality: [3, 4], weight: 1 },
    ],
    colours: PANTS_COLOURS, details: ["Bundfalten · weites Bein", "elastischer Bund · weites Bein", "hoher Bund · Bundfalten"],
    flagsFor: () => ["pleats"], seasons: [SPRING_SUMMER, MID_SEASON], tags: ["elegant", "bequem", "minimalistisch"], patterns: [["Uni", 90], ["Streifen", 10]], scenes: [["boden", 5], ["bett", 5]],
  },
  "rock-kurz": {
    category: "skirt", layer: null, gender: "m", share: 0.025, length: "short", waterproof: "none", price: [2900, 9900],
    forms: [
      { material: "Baumwolle", noun: "Minirock", sub: "Minirock", texture: "glatt", warmth: [1, 1], formality: [1, 2], weight: 2 },
      { material: "Denim", noun: "Jeansrock", sub: "Jeansrock", texture: "denim", warmth: [1, 1], formality: [1, 2], weight: 2 },
      { material: "Wolle", noun: "Wollrock", sub: "Rock", texture: "wolle", warmth: [2, 2], formality: [3, 3], weight: 1 },
    ],
    colours: SKIRT_COLOURS, details: ["A-Linie · verdeckter Reißverschluss", "Taschen · Knopfleiste", "A-Linie · hoher Bund"],
    seasons: [SPRING_SUMMER, MID_SEASON], tags: ["casual", "urban"], patterns: [["Uni", 76], ["Karo", 16], ["Streifen", 8]], scenes: [["boden", 5], ["bett", 5]],
  },
  "rock-lang": {
    category: "skirt", layer: null, gender: "m", share: 0.025, length: "regular", waterproof: "none", price: [3900, 12900],
    forms: [
      { material: "Viskose", noun: "Midirock", sub: "Midirock", texture: "glatt", warmth: [1, 1], formality: [3, 4], weight: 3 },
      { material: "Wolle", noun: "Faltenrock", sub: "Faltenrock", texture: "wolle", warmth: [2, 2], formality: [3, 4], weight: 2 },
      { material: "Mischgewebe", noun: "Plisseerock", sub: "Plisseerock", texture: "glatt", warmth: [1, 1], formality: [3, 4], weight: 2 },
    ],
    colours: SKIRT_COLOURS, details: ["Plissee · elastischer Bund", "Falten · verdeckter Reißverschluss", "Wickeloptik · Schlitz"],
    seasons: [MID_SEASON, SPRING_SUMMER, ALL_YEAR], tags: ["elegant", "romantisch"], patterns: [["Uni", 76], ["Karo", 8], ["Blumen", 16]], scenes: [["boden", 4], ["bett", 6]],
  },
  kleid: {
    category: "dress", layer: null, gender: "n", share: 0.05, length: "regular", waterproof: "none", price: [4900, 19900],
    forms: [
      { material: "Viskose", noun: "Kleid", sub: "Kleid", texture: "glatt", warmth: [1, 2], formality: [3, 4], weight: 4 },
      { material: "Baumwolle", noun: "Sommerkleid", sub: "Sommerkleid", texture: "glatt", warmth: [1, 1], formality: [2, 3], weight: 3 },
      { material: "Wolle", noun: "Strickkleid", sub: "Strickkleid", texture: "strick", warmth: [3, 3], formality: [3, 3], weight: 1 },
    ],
    colours: SKIRT_COLOURS, details: ["V-Ausschnitt · Bindegürtel", "V-Ausschnitt · ausgestellter Rock", "Kurzarm · Taillennaht"],
    seasons: [SPRING_SUMMER, MID_SEASON], tags: ["elegant", "romantisch", "verspielt"], patterns: [["Uni", 50], ["Blumen", 38], ["Streifen", 6], ["Karo", 6]], scenes: [["bett", 6], ["wand", 3], ["boden", 1]],
  },
  regenjacke: {
    category: "outerwear", layer: null, gender: "f", share: 0.03, length: "short", waterproof: "outer", price: [7900, 24900],
    forms: [
      { material: "Nylon", noun: "Regenjacke", sub: "Regenjacke", texture: "nylon", warmth: [1, 2], formality: [1, 2], weight: 4 },
      { material: "Polyester", noun: "Funktionsjacke", sub: "Regenjacke", texture: "nylon", warmth: [2, 2], formality: [1, 2], weight: 2 },
    ],
    colours: [["dunkelgruen", 10], ["dunkelblau", 10], ["schwarz", 10], ["olivgruen", 5], ["senf", 4], ["grau", 5], ["rot", 3], ["petrol", 4]],
    details: ["Kapuze · verschweißte Nähte", "Kapuze · Reißverschlusstaschen", "Kapuze · Tunnelzug am Saum", "Kapuze · Klettbündchen"],
    seasons: [MID_SEASON, ALL_YEAR], tags: ["sportlich", "praktisch", "urban"], patterns: UNI, scenes: [["wand", 6], ["bett", 3], ["boden", 1]],
  },
  mantel: {
    category: "outerwear", layer: null, gender: "m", share: 0.03, length: "long", waterproof: "none", price: [14900, 49900],
    forms: [
      { material: "Wolle", noun: "Wollmantel", sub: "Mantel", texture: "wolle", warmth: [4, 5], formality: [4, 5], weight: 5 },
      { material: "Kaschmir", noun: "Kaschmirmantel", sub: "Mantel", texture: "wolle", warmth: [4, 5], formality: [5, 5], weight: 1 },
      { material: "Baumwolle", noun: "Trenchcoat", sub: "Trenchcoat", texture: "glatt", warmth: [2, 3], formality: [3, 4], weight: 2 },
    ],
    colours: OUTER_COLOURS, details: ["Reverskragen · verdeckte Knopfleiste", "zweireihig · Pattentaschen", "Reverskragen · Gürtel", "einreihig · Pattentaschen"],
    flagsFor: (d) => [d.includes("zweireihig") ? "double-breasted" : "", d.includes("Gürtel") ? "belted" : ""].filter(Boolean),
    seasons: [AUTUMN_WINTER], tags: ["klassisch", "elegant", "business"], patterns: [["Uni", 90], ["Karo", 10]], scenes: [["wand", 7], ["bett", 3]],
  },
  blazer: {
    category: "outerwear", layer: null, gender: "m", share: 0.04, length: "regular", waterproof: "none", price: [9900, 34900],
    forms: [
      { material: "Wolle", noun: "Blazer", sub: "Blazer", texture: "wolle", warmth: [2, 3], formality: [4, 5], weight: 5 },
      { material: "Baumwolle", noun: "Baumwoll-Sakko", sub: "Sakko", texture: "glatt", warmth: [2, 2], formality: [3, 4], weight: 2 },
      { material: "Leinen", noun: "Leinensakko", sub: "Sakko", texture: "leinen", warmth: [1, 1], formality: [3, 3], weight: 1 },
    ],
    colours: OUTER_COLOURS, details: ["Spitzrevers · zwei Knöpfe", "Spitzrevers · Pattentaschen", "Reverskragen · Brusttasche", "Spitzrevers · Schlitz hinten"],
    seasons: [MID_SEASON, ALL_YEAR], tags: ["klassisch", "business", "elegant"], patterns: [["Uni", 80], ["Karo", 12], ["Streifen", 8]], scenes: [["wand", 7], ["bett", 3]],
  },
  feldjacke: {
    category: "outerwear", layer: null, gender: "f", share: 0.03, length: "regular", waterproof: "outer", price: [8900, 29900],
    forms: [
      { material: "Baumwolle", noun: "Feldjacke", sub: "Feldjacke", texture: "leinen", warmth: [2, 3], formality: [1, 2], weight: 4 },
      { material: "Nylon", noun: "Parka-Jacke", sub: "Parka", texture: "nylon", warmth: [3, 3], formality: [1, 2], weight: 1 },
    ],
    colours: [["olivgruen", 14], ["khaki", 8], ["schwarz", 6], ["dunkelblau", 6], ["beige", 6], ["braun", 4]],
    details: ["vier Pattentaschen · Kordelzug", "Stehkragen · Druckknöpfe", "vier Pattentaschen · Schulterklappen"],
    seasons: [MID_SEASON], tags: ["rustikal", "casual", "praktisch"], patterns: UNI, scenes: [["wand", 5], ["bett", 4], ["boden", 1]],
  },
  sneaker: {
    category: "shoes", layer: null, gender: "p", share: 0.06, length: null, waterproof: "shoe", price: [5900, 14900],
    forms: [
      { material: "Leder", noun: "Sneaker", sub: "Sneaker", texture: "leder", warmth: [1, 1], formality: [1, 2], weight: 5 },
      { material: "Canvas", noun: "Canvas-Sneaker", sub: "Sneaker", texture: "leinen", warmth: [1, 1], formality: [1, 1], weight: 2 },
    ],
    colours: SHOE_COLOURS, details: ["Schnürung · weiße Sohle", "Schnürung · Gummikappe", "Schnürung · Kontraststreifen", "Schnürung · dicke Sohle"],
    flagsFor: (d) => [d.includes("Gummikappe") ? "toe-cap" : "", d.includes("Kontraststreifen") ? "stripe" : "", d.includes("dicke") ? "chunky" : ""].filter(Boolean),
    seasons: [SPRING_SUMMER, MID_SEASON], tags: ["casual", "sportlich", "urban"], patterns: UNI, scenes: [["boden", 8], ["bett", 2]],
  },
  chelsea: {
    category: "shoes", layer: null, gender: "p", share: 0.03, length: null, waterproof: "shoe", price: [9900, 29900],
    forms: [
      { material: "Leder", noun: "Chelsea-Boots", sub: "Stiefelette", texture: "leder", warmth: [2, 3], formality: [3, 4], weight: 5 },
      { material: "Veloursleder", noun: "Chelsea-Boots aus Veloursleder", sub: "Stiefelette", texture: "wolle", warmth: [2, 3], formality: [3, 3], weight: 1 },
    ],
    colours: [["schwarz", 14], ["dunkelbraun", 10], ["braun", 8], ["cognac", 6], ["grau", 3]],
    details: ["Gummizug · Ledersohle", "Gummizug · Profilsohle", "Gummizug · Blockabsatz", "Gummizug · Zuglasche"],
    seasons: [AUTUMN_WINTER, MID_SEASON], tags: ["klassisch", "urban", "elegant"], patterns: UNI, scenes: [["boden", 8], ["bett", 2]],
  },
  lederschuh: {
    category: "shoes", layer: null, gender: "p", share: 0.05, length: null, waterproof: "shoe", price: [9900, 32900],
    forms: [
      { material: "Leder", noun: "Lederschuhe", sub: "Derby", texture: "leder", warmth: [1, 2], formality: [4, 5], weight: 5 },
      { material: "Leder", noun: "Oxford-Schuhe", sub: "Oxford", texture: "leder", warmth: [1, 2], formality: [5, 5], weight: 2 },
      { material: "Leder", noun: "Budapester", sub: "Budapester", texture: "leder", warmth: [1, 2], formality: [4, 5], weight: 1 },
    ],
    colours: [["schwarz", 16], ["braun", 10], ["dunkelbraun", 8], ["cognac", 8], ["bordeaux", 4]],
    details: ["Schnürung · Lyra-Naht", "Schnürung · Lochmuster", "Schnürung · Zehenkappe", "Schnürung · Ledersohle"],
    flagsFor: (d) => [d.includes("Lochmuster") ? "brogue" : "", d.includes("Zehenkappe") ? "cap-toe" : ""].filter(Boolean),
    seasons: [ALL_YEAR], tags: ["klassisch", "business", "elegant"], patterns: UNI, scenes: [["boden", 8], ["bett", 2]],
  },
  tasche: {
    category: "accessory", layer: null, gender: "f", share: 0.035, length: null, waterproof: "bag", price: [4900, 29900],
    forms: [
      { material: "Leder", noun: "Umhängetasche", sub: "Umhängetasche", texture: "leder", warmth: [1, 1], formality: [3, 4], weight: 3 },
      { material: "Canvas", noun: "Canvastasche", sub: "Tasche", texture: "leinen", warmth: [1, 1], formality: [1, 2], weight: 3 },
      { material: "Leder", noun: "Aktentasche", sub: "Aktentasche", texture: "leder", warmth: [1, 1], formality: [4, 5], weight: 1 },
    ],
    colours: ACC_COLOURS, details: ["Überschlag · Schnalle", "Reißverschluss · zwei Fächer", "Überschlag · Außentasche", "Magnetverschluss"],
    seasons: [ALL_YEAR], tags: ["klassisch", "praktisch", "urban"], patterns: UNI, scenes: [["boden", 5], ["bett", 5]],
  },
  schal: {
    category: "accessory", layer: null, gender: "m", share: 0.03, length: null, waterproof: "none", price: [1900, 9900],
    forms: [
      { material: "Wolle", noun: "Wollschal", sub: "Schal", texture: "strick", warmth: [2, 3], formality: [2, 3], weight: 3 },
      { material: "Kaschmir", noun: "Kaschmirschal", sub: "Schal", texture: "strick", warmth: [3, 3], formality: [3, 4], weight: 1 },
      { material: "Baumwolle", noun: "Baumwollschal", sub: "Schal", texture: "glatt", warmth: [1, 1], formality: [2, 3], weight: 2 },
    ],
    colours: ACC_COLOURS, details: ["Fransen · lang", "gesäumte Kanten", "Fransen · doppelt gelegt"],
    flagsFor: (d) => (d.includes("Fransen") ? ["fringe"] : []),
    seasons: [AUTUMN_WINTER, MID_SEASON], tags: ["casual", "klassisch"], patterns: [["Uni", 52], ["Karo", 28], ["Streifen", 20]], scenes: [["boden", 5], ["bett", 5]],
  },
  guertel: {
    category: "accessory", layer: null, gender: "m", share: 0.025, length: null, waterproof: "none", price: [2900, 11900],
    forms: [{ material: "Leder", noun: "Ledergürtel", sub: "Gürtel", texture: "leder", warmth: [1, 1], formality: [2, 5] }],
    colours: [["schwarz", 14], ["braun", 12], ["dunkelbraun", 8], ["cognac", 8]], details: ["silberne Schnalle", "goldene Schnalle", "schmal · silberne Schnalle", "Ziernaht"],
    flagsFor: (d) => [d.includes("goldene") ? "gold" : "silver", d.includes("schmal") ? "narrow" : ""].filter(Boolean),
    seasons: [ALL_YEAR], tags: ["klassisch", "business"], patterns: UNI, scenes: [["boden", 5], ["bett", 5]],
  },
};
const KINDS = Object.keys(SPECS) as Kind[];

// ---------------------------------------------------------------- provenance

const PROVENANCE_WEIGHTS: Record<string, readonly (readonly [Certainty, number])[]> = {
  visual: [["recognized", 60], ["confirmed", 30], ["estimated", 10]],
  material: [["recognized", 40], ["confirmed", 25], ["estimated", 35]],
  rating: [["estimated", 60], ["confirmed", 25], ["recognized", 15]],
  waterproof: [["confirmed", 40], ["estimated", 40], ["recognized", 20]],
  soft: [["estimated", 50], ["confirmed", 30], ["recognized", 20]],
};
const ATTRIBUTE_GROUP: Record<Attribute, keyof typeof PROVENANCE_WEIGHTS> = {
  subcategory: "visual", color: "visual", secondaryColors: "visual", printColors: "visual", fit: "visual", pattern: "visual", layer: "visual", length: "visual", detail: "visual", lettering: "visual",
  material: "material", warmth: "rating", formality: "rating", waterproof: "waterproof", seasons: "soft", styleTags: "soft",
};

/** "a,b" strings keep the hand-written items short. */
function provenance(confirmed: string, recognized: string, estimated: string): Provenance {
  const result: Provenance = {};
  const fill = (list: string, certainty: Certainty) => {
    for (const a of list.split(",").map((s) => s.trim()).filter(Boolean)) result[a as Attribute] = certainty;
  };
  fill(estimated, "estimated");
  fill(recognized, "recognized");
  fill(confirmed, "confirmed");
  return result;
}

// ---------------------------------------------------------------- curated items

type CuratedSpec = {
  key: string; name: string; kind: Kind; category: Garment["category"]; layer?: Garment["layer"];
  subcategory: string; colour: ColourKey | [name: string, hex: string]; material: string; texture: Texture;
  warmth: number; formality: number; waterproof: boolean | null; length: Garment["length"];
  seasons: string[]; tags: string[]; detail: string; price: number | null;
  pattern?: PatternName; color2?: string; secondary?: SecondaryColor[]; patternAngle?: number; patternScale?: number;
  flags?: string[]; prov: [confirmed: string, recognized: string, estimated: string];
  scene: Scene; sceneColor: string; sceneColor2?: string; light: number; lightX?: number; warm?: number; rotation?: number; scale?: number; dx?: number; dy?: number;
  color3?: string; variant?: number;
};

const curatedSpecs: CuratedSpec[] = [
  { key: "hose-dunkelblau", name: "Dunkelblaue Wollhose", kind: "hose", category: "pants", subcategory: "Stoffhose", colour: "dunkelblau", material: "Wolle", texture: "wolle", warmth: 3, formality: 4, waterproof: null, length: "regular", seasons: ["herbst", "winter", "frühling"], tags: ["klassisch", "business"], detail: "Bundfalte · Gürtelschlaufen", price: 12900, flags: ["pleats", "belt-loops", "crease"], prov: ["subcategory,color,material,length,detail", "pattern", "warmth,formality,seasons,styleTags"], scene: "boden", sceneColor: "#9B7B5B", light: 0.82, lightX: -0.4, warm: 0.5, rotation: -2, scale: 0.96 },
  { key: "pullover-offwhite", name: "Feinstrickpullover in Off-White", kind: "rundhals", category: "top", layer: "mid", subcategory: "Pullover", colour: "offwhite", material: "Merinowolle", texture: "strick", warmth: 2, formality: 3, waterproof: null, length: null, seasons: ["herbst", "winter", "frühling"], tags: ["klassisch", "minimalistisch"], detail: "Rundhals · feine Rippe", price: 8900, flags: ["rib-hem"], prov: ["subcategory,color,material,layer,detail", "pattern", "warmth,formality,seasons,styleTags"], scene: "bett", sceneColor: "#7C8794", light: 0.86, lightX: 0.3, rotation: 3 },
  { key: "rollkragen-grau", name: "Grauer Rollkragenpullover", kind: "rollkragen", category: "top", layer: "mid", subcategory: "Rollkragenpullover", colour: "grau", material: "Wolle", texture: "strick", warmth: 3, formality: 3, waterproof: null, length: null, seasons: ["herbst", "winter"], tags: ["klassisch", "elegant"], detail: "Rollkragen · gerippter Saum", price: 9900, flags: ["rib-hem"], prov: ["subcategory,color,layer", "material,pattern,detail", "warmth,formality,seasons"], scene: "boden", sceneColor: "#B8956A", light: 0.78, lightX: -0.5, warm: 0.6, rotation: -3 },
  { key: "cardigan-camel", name: "Camelfarbener Cardigan", kind: "cardigan", category: "top", layer: "mid", subcategory: "Cardigan", colour: "camel", material: "Wolle", texture: "strick", warmth: 2, formality: 3, waterproof: null, length: null, seasons: ["herbst", "frühling"], tags: ["casual", "klassisch"], detail: "V-Ausschnitt · Lederknöpfe", price: 11900, prov: ["subcategory,color,layer", "material,pattern,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#C9C3B8", light: 0.9, lightX: 0.2, rotation: 2 },
  { key: "hemd-weiss", name: "Weißes Hemd", kind: "hemd", category: "top", layer: "base", subcategory: "Hemd", colour: "weiss", material: "Baumwolle", texture: "glatt", warmth: 1, formality: 4, waterproof: null, length: null, seasons: ["frühling", "sommer", "herbst", "winter"], tags: ["klassisch", "business"], detail: "Kentkragen · verdeckte Knopfleiste", price: 7900, flags: ["hidden-placket"], prov: ["subcategory,color,pattern,layer", "material,detail", "warmth,formality,seasons"], scene: "wand", sceneColor: "#E6E4DE", sceneColor2: "#D8D5CE", light: 0.97, lightX: -0.3, warm: -0.1, rotation: 0 },
  { key: "hemd-streifen", name: "Blau gestreiftes Hemd", kind: "hemd", category: "top", layer: "base", subcategory: "Hemd", colour: ["hellblau", "#EDF0F4"], material: "Baumwolle", texture: "glatt", warmth: 1, formality: 3, waterproof: null, length: null, seasons: ["frühling", "sommer", "herbst"], tags: ["klassisch", "business"], detail: "Button-down-Kragen · Brusttasche", price: 6900, pattern: "Streifen", color2: "#5B7FB0", patternScale: 0.8, patternAngle: 0, flags: ["pocket"], secondary: [{ name: "blau", hex: "#5B7FB0" }], prov: ["subcategory,color,pattern,layer", "secondaryColors,material", "warmth,formality,seasons"], scene: "wand", sceneColor: "#CBBFAE", sceneColor2: "#B8AB98", light: 0.84, lightX: 0.4, warm: 0.4, rotation: 1 },
  { key: "tshirt-weiss", name: "Weißes T-Shirt", kind: "tshirt", category: "top", layer: "base", subcategory: "T-Shirt", colour: "weiss", material: "Baumwolle", texture: "glatt", warmth: 1, formality: 1, waterproof: null, length: null, seasons: ["frühling", "sommer"], tags: ["casual", "minimalistisch"], detail: "Rundhals · schmaler Kragen", price: 2500, prov: ["subcategory,color,pattern", "material,layer,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#8D9AA6", light: 0.92, lightX: -0.2, rotation: -2 },
  { key: "tshirt-anthrazit", name: "Anthrazitfarbenes T-Shirt", kind: "tshirt", category: "top", layer: "base", subcategory: "T-Shirt", colour: "anthrazit", material: "Baumwolle", texture: "glatt", warmth: 1, formality: 1, waterproof: null, length: null, seasons: ["frühling", "sommer", "herbst"], tags: ["casual", "minimalistisch"], detail: "Rundhals · Brusttasche", price: 2900, flags: ["pocket"], prov: ["subcategory,color", "material,layer,pattern,detail", "warmth,formality,seasons"], scene: "boden", sceneColor: "#6E5442", light: 0.6, lightX: 0.6, warm: 0.7, rotation: 4 },
  { key: "jacke-regen", name: "Kurze dunkelgrüne Regenjacke", kind: "regenjacke", category: "outerwear", subcategory: "Regenjacke", colour: "dunkelgruen", material: "Nylon", texture: "nylon", warmth: 2, formality: 2, waterproof: true, length: "short", seasons: ["frühling", "herbst", "winter"], tags: ["sportlich", "praktisch"], detail: "Kapuze · verschweißte Nähte", price: 14900, prov: ["subcategory,color,waterproof,length,detail", "material,pattern", "warmth,formality,seasons"], scene: "wand", sceneColor: "#D9D3C7", sceneColor2: "#C6BEB0", light: 0.88, lightX: 0.3, warm: 0.2, rotation: 0 },
  { key: "mantel-grau", name: "Langer grauer Wollmantel", kind: "mantel", category: "outerwear", subcategory: "Mantel", colour: "grau", material: "Wolle", texture: "wolle", warmth: 5, formality: 4, waterproof: false, length: "long", seasons: ["herbst", "winter"], tags: ["klassisch", "elegant"], detail: "Reverskragen · verdeckte Knopfleiste", price: 24900, flags: ["hidden-placket"], prov: ["subcategory,color,length,waterproof,material", "pattern,detail", "warmth,formality,seasons"], scene: "wand", sceneColor: "#B9B3A8", sceneColor2: "#A29B8E", light: 0.8, lightX: -0.4, warm: 0.3, rotation: 0, scale: 0.97 },
  { key: "blazer-navy", name: "Marineblauer Blazer", kind: "blazer", category: "outerwear", subcategory: "Blazer", colour: "marine", material: "Wolle", texture: "wolle", warmth: 2, formality: 4, waterproof: false, length: "regular", seasons: ["frühling", "herbst"], tags: ["klassisch", "business", "elegant"], detail: "Spitzrevers · Pattentaschen", price: 19900, flags: ["flap-pockets"], prov: ["subcategory,color,waterproof", "material,pattern,length,detail", "warmth,formality,seasons"], scene: "wand", sceneColor: "#C9CFD0", sceneColor2: "#B4BBBD", light: 0.85, lightX: 0.4, rotation: 1 },
  { key: "jacke-feld", name: "Olivgrüne Feldjacke", kind: "feldjacke", category: "outerwear", subcategory: "Feldjacke", colour: "olivgruen", material: "Baumwolle", texture: "leinen", warmth: 3, formality: 2, waterproof: null, length: "regular", seasons: ["frühling", "herbst"], tags: ["rustikal", "casual"], detail: "vier Pattentaschen · Kordelzug", price: 12900, prov: ["subcategory,color,length", "material,pattern,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#A59A8C", light: 0.74, lightX: -0.5, warm: 0.5, rotation: -3 },
  { key: "schuhe-schwarz", name: "Schwarze Lederschuhe", kind: "lederschuh", category: "shoes", subcategory: "Derby", colour: "schwarz", material: "Leder", texture: "leder", warmth: 1, formality: 4, waterproof: false, length: null, seasons: ["frühling", "sommer", "herbst", "winter"], tags: ["klassisch", "business"], detail: "Schnürung · Zehenkappe", price: 17900, flags: ["cap-toe"], prov: ["subcategory,color,waterproof", "material,pattern,detail", "formality,warmth,seasons"], scene: "boden", sceneColor: "#8A6A4A", light: 0.7, lightX: 0.4, warm: 0.5, rotation: -5, scale: 0.94 },
  { key: "stiefel-chelsea", name: "Dunkelbraune Chelsea-Boots", kind: "chelsea", category: "shoes", subcategory: "Stiefelette", colour: "dunkelbraun", material: "Leder", texture: "leder", warmth: 2, formality: 3, waterproof: true, length: null, seasons: ["herbst", "winter", "frühling"], tags: ["klassisch", "urban"], detail: "Gummizug · Profilsohle", price: 19900, prov: ["subcategory,color,waterproof,material", "pattern,detail", "formality,warmth,seasons"], scene: "boden", sceneColor: "#A8A59C", light: 0.8, lightX: -0.3, rotation: 3 },
  { key: "sneaker-weiss", name: "Weiße Sneaker", kind: "sneaker", category: "shoes", subcategory: "Sneaker", colour: "weiss", material: "Leder", texture: "leder", warmth: 1, formality: 2, waterproof: false, length: null, seasons: ["frühling", "sommer", "herbst"], tags: ["casual", "minimalistisch"], detail: "Schnürung · weiße Sohle", price: 8900, secondary: [{ name: "grau", hex: "#B9BCC0" }], color2: "#B9BCC0", prov: ["subcategory,color", "material,secondaryColors,detail", "waterproof,formality,warmth"], scene: "boden", sceneColor: "#B8956A", light: 0.9, lightX: 0.3, warm: 0.4, rotation: -2 },
  { key: "tasche-gruen", name: "Dunkelgrüne Umhängetasche", kind: "tasche", category: "accessory", subcategory: "Umhängetasche", colour: "dunkelgruen", material: "Canvas", texture: "leinen", warmth: 1, formality: 3, waterproof: null, length: null, seasons: ["frühling", "sommer", "herbst", "winter"], tags: ["praktisch", "klassisch"], detail: "Überschlag · Schnalle", price: 9900, color2: "#8B5A2B", secondary: [{ name: "cognac", hex: "#8B5A2B" }], prov: ["subcategory,color", "material,secondaryColors,detail", "formality,seasons"], scene: "bett", sceneColor: "#D8D4CC", light: 0.86, lightX: 0.3, rotation: 2 },
  { key: "hose-chino-beige", name: "Beige Chinohose", kind: "hose", category: "pants", subcategory: "Chino", colour: "beige", material: "Baumwolle", texture: "glatt", warmth: 2, formality: 3, waterproof: null, length: "regular", seasons: ["frühling", "sommer", "herbst"], tags: ["casual", "klassisch"], detail: "glatter Bund · schräge Taschen", price: 6900, flags: ["belt-loops"], prov: ["subcategory,color", "material,pattern,length,detail", "warmth,formality,seasons"], scene: "boden", sceneColor: "#9B7B5B", light: 0.88, lightX: 0.2, warm: 0.3, rotation: 3 },
  { key: "jeans-indigo", name: "Dunkle Jeans", kind: "jeans", category: "pants", subcategory: "Jeans", colour: "indigo", material: "Denim", texture: "denim", warmth: 2, formality: 2, waterproof: null, length: "regular", seasons: ["frühling", "herbst", "winter"], tags: ["casual", "urban"], detail: "fünf Taschen · gerade", price: 8900, prov: ["subcategory,color,material", "pattern,length,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#B5B0A6", light: 0.76, lightX: -0.4, rotation: -2 },
  { key: "rock-bordeaux", name: "Bordeaux Midirock", kind: "rock-lang", category: "skirt", subcategory: "Midirock", colour: "bordeaux", material: "Viskose", texture: "glatt", warmth: 1, formality: 3, waterproof: null, length: "regular", seasons: ["frühling", "herbst"], tags: ["elegant", "romantisch"], detail: "Plissee · elastischer Bund", price: 5900, prov: ["subcategory,color", "material,pattern,length,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#C9C3B8", light: 0.9, lightX: 0.2, rotation: 2 },
  { key: "kleid-blumen", name: "Cremefarbenes Kleid mit Blumenmuster", kind: "kleid", category: "dress", subcategory: "Sommerkleid", colour: "creme", material: "Viskose", texture: "glatt", warmth: 1, formality: 3, waterproof: null, length: "regular", seasons: ["frühling", "sommer"], tags: ["romantisch", "verspielt"], detail: "V-Ausschnitt · Bindegürtel", price: 8900, pattern: "Blumen", color2: "#B5443B", color3: "#4F7A52", patternScale: 1, secondary: [{ name: "rot", hex: "#B5443B" }, { name: "grün", hex: "#4F7A52" }], prov: ["subcategory,color,pattern", "secondaryColors,material,length,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#7C8794", light: 0.88, lightX: -0.2, rotation: -2 },
  { key: "schal-karo", name: "Karierter Wollschal in Bordeaux", kind: "schal", category: "accessory", subcategory: "Schal", colour: "bordeaux", material: "Wolle", texture: "strick", warmth: 2, formality: 3, waterproof: null, length: null, seasons: ["herbst", "winter"], tags: ["klassisch", "casual"], detail: "Fransen · lang", price: 4900, pattern: "Karo", color2: "#E3D9C3", patternScale: 1, flags: ["fringe"], secondary: [{ name: "creme", hex: "#E3D9C3" }], prov: ["subcategory,color,pattern", "secondaryColors,material,detail", "warmth,formality,seasons"], scene: "bett", sceneColor: "#8D9AA6", light: 0.84, lightX: 0.3, rotation: 3 },
  { key: "schuhe-derby-braun", name: "Braune Derby-Schuhe", kind: "lederschuh", category: "shoes", subcategory: "Derby", colour: "braun", material: "Leder", texture: "leder", warmth: 1, formality: 4, waterproof: false, length: null, seasons: ["frühling", "herbst"], tags: ["klassisch", "business"], detail: "Schnürung · Lochmuster", price: 15900, flags: ["brogue"], prov: ["subcategory,color,waterproof,material", "pattern,detail", "formality,warmth,seasons"], scene: "boden", sceneColor: "#A8A59C", light: 0.78, lightX: 0.4, rotation: 4 },
  { key: "guertel-braun", name: "Brauner Ledergürtel", kind: "guertel", category: "accessory", subcategory: "Gürtel", colour: "braun", material: "Leder", texture: "leder", warmth: 1, formality: 3, waterproof: null, length: null, seasons: ["frühling", "sommer", "herbst", "winter"], tags: ["klassisch"], detail: "silberne Schnalle", price: 3900, flags: ["silver"], prov: ["subcategory,color", "material,detail", "formality,seasons"], scene: "boden", sceneColor: "#6E5442", light: 0.66, lightX: -0.4, warm: 0.6, rotation: 0 },
  { key: "bluse-hellblau", name: "Hellblaue Bluse", kind: "bluse", category: "top", layer: "base", subcategory: "Bluse", colour: "hellblau", material: "Viskose", texture: "glatt", warmth: 1, formality: 3, waterproof: null, length: null, seasons: ["frühling", "sommer", "herbst"], tags: ["elegant", "business"], detail: "V-Ausschnitt · weiter Ärmel", price: 5900, prov: ["subcategory,color,layer", "material,pattern,detail", "warmth,formality,seasons"], scene: "wand", sceneColor: "#E6E1D5", sceneColor2: "#D6D0C2", light: 0.9, lightX: -0.3, rotation: 1 },
];

function toCurated(spec: CuratedSpec): DemoItem {
  const colour = Array.isArray(spec.colour) ? { name: spec.colour[0], hex: spec.colour[1] } : COLOUR[spec.colour];
  const hex = Array.isArray(spec.colour) ? spec.colour[1] : colour.hex;
  const index = curatedSpecs.indexOf(spec);
  return {
    key: spec.key, synthetic: true, name: spec.name, category: spec.category, layer: spec.category === "top" ? (spec.layer ?? "base") : null,
    subcategory: spec.subcategory, colorName: colour.name, colorHex: hex, pattern: spec.pattern ?? "Uni", material: spec.material,
    warmth: spec.warmth, formality: spec.formality, waterproof: spec.waterproof, length: spec.length, seasons: spec.seasons, styleTags: spec.tags,
    provenance: provenance(...spec.prov), neverWear: false, detail: spec.detail, secondaryColors: spec.secondary ?? [], priceCents: spec.price,
    photo: {
      kind: spec.kind, color: hex, color2: spec.color2 ?? null, color3: spec.color3 ?? null, pattern: spec.pattern ?? "Uni",
      patternScale: spec.patternScale ?? 1, patternAngle: spec.patternAngle ?? 0, texture: spec.texture, flags: spec.flags ?? [], variant: spec.variant ?? 0,
      scene: spec.scene, sceneColor: spec.sceneColor, sceneColor2: spec.sceneColor2 ?? spec.sceneColor, light: spec.light, lightX: spec.lightX ?? 0,
      warm: spec.warm ?? 0, rotation: spec.rotation ?? 0, scale: spec.scale ?? 1, dx: spec.dx ?? 0, dy: spec.dy ?? 0, noise: 0.5, seed: 1000 + index * 17,
    },
  };
}

// ---------------------------------------------------------------- generated items

const ENDING = { m: "er", f: "e", n: "es", p: "e" } as const;
const cap = (s: string) => s[0].toLocaleUpperCase("de") + s.slice(1);

function adjective(colour: Colour, gender: KindSpec["gender"]) {
  return cap(colour.fixed ? colour.adj : colour.adj + ENDING[gender]);
}

function composeName(spec: KindSpec, form: Form, colour: Colour, pattern: PatternName): string {
  const fixedStart = colour.fixed;
  switch (pattern) {
    case "Streifen":
      return fixedStart ? `${cap(colour.adj)} gestreift${ENDING[spec.gender]} ${form.noun}` : `${cap(colour.adj)} gestreift${ENDING[spec.gender]} ${form.noun}`;
    case "Karo":
      return `${cap(colour.adj)} kariert${ENDING[spec.gender]} ${form.noun}`;
    case "Blumen":
      return `${adjective(colour, spec.gender)} ${form.noun} mit Blumenmuster`;
    default:
      return `${adjective(colour, spec.gender)} ${form.noun}`;
  }
}

const SCENE_COLOURS: Record<Scene, readonly string[]> = {
  wand: ["#E8E4DC", "#D9D3C7", "#C8CFD0", "#E6E1D5", "#9BA7A0", "#B9A99A", "#CFC9BE", "#EDEBE6"],
  boden: ["#9B7B5B", "#B8956A", "#6E5442", "#A8A59C", "#8A6A4A", "#C2A27C", "#5F4D3F", "#B7B1A6"],
  bett: ["#D8D4CC", "#8D9AA6", "#A59A8C", "#E5DED2", "#7C8794", "#C9C3B8", "#B5B0A6", "#9AA39B"],
};

function makePhoto(kind: Kind, spec: KindSpec, form: Form, hex: string, r: Rng, extra: Partial<PhotoParams>): PhotoParams {
  const scene = weighted(r, spec.scenes);
  const dark = chance(r, 0.22);
  const sceneColor = pick(r, SCENE_COLOURS[scene]);
  return {
    kind, color: hex, color2: null, color3: null, pattern: "Uni", patternScale: between(r, 0.8, 1.3), patternAngle: 0, texture: form.texture, flags: [],
    variant: intBetween(r, 0, 3), scene, sceneColor, sceneColor2: jitterHex(sceneColor, r, 14),
    light: dark ? between(r, 0.42, 0.66) : between(r, 0.7, 1), lightX: between(r, -0.8, 0.8), warm: between(r, -0.3, 0.9),
    rotation: between(r, -5, 5), scale: between(r, 0.9, 1), dx: between(r, -40, 40), dy: between(r, -30, 30), noise: between(r, 0.3, 0.9),
    seed: Math.floor(r() * 1e9), ...extra,
  };
}

function patternColours(pattern: PatternName, base: Colour, r: Rng): { color2: string | null; color3: string | null; secondary: SecondaryColor[] } {
  if (pattern === "Uni") return { color2: null, color3: null, secondary: [] };
  const lightBase = base.hex > "#888888";
  const partner = lightBase ? pick(r, [COLOUR.dunkelblau, COLOUR.blau, COLOUR.bordeaux, COLOUR.dunkelgruen, COLOUR.grau]) : pick(r, [COLOUR.weiss, COLOUR.creme, COLOUR.hellgrau, COLOUR.senf]);
  const secondary = [{ name: partner.name, hex: partner.hex }];
  if (pattern === "Blumen") {
    const third = pick(r, [COLOUR.rosa, COLOUR.senf, COLOUR.gruen, COLOUR.hellblau]);
    secondary.push({ name: third.name, hex: third.hex });
    return { color2: partner.hex, color3: third.hex, secondary };
  }
  return { color2: partner.hex, color3: null, secondary };
}

function waterproofFor(spec: KindSpec, form: Form, r: Rng): boolean | null {
  if (spec.waterproof === "outer") return chance(r, 0.28) ? null : form.texture === "nylon" ? chance(r, 0.92) : chance(r, 0.35);
  if (spec.waterproof === "shoe") return chance(r, 0.3) ? null : form.material === "Leder" && spec.category === "shoes" ? chance(r, 0.4) : false;
  return null;
}

function generate(kind: Kind, r: Rng, index: number, overrides: { colour?: Colour; detail?: string; hexJitter?: number } = {}): DemoItem {
  const spec = SPECS[kind];
  const form = weighted(r, spec.forms.map((f) => [f, f.weight ?? 1] as const));
  const colour = overrides.colour ?? COLOUR[weighted(r, spec.colours)];
  const pattern = weighted(r, spec.patterns);
  const hex = jitterHex(colour.hex, r, overrides.hexJitter ?? 7);
  const { color2, color3, secondary } = patternColours(pattern, colour, r);
  const detail = overrides.detail ?? pick(r, spec.details);
  const flags = spec.flagsFor?.(detail) ?? [];
  const material = form.material;
  const warmth = intBetween(r, form.warmth[0], form.warmth[1]);
  const formality = intBetween(r, form.formality[0], form.formality[1]);
  const length: Garment["length"] = spec.length === "var" ? null : spec.length;
  const waterproof = waterproofFor(spec, form, r);
  const [pMin, pMax] = spec.price;
  const priceCents = chance(r, 0.15) ? null : Math.round(between(r, pMin, pMax) / 100) * 100 - 1;

  // Unknown values: null, and no provenance entry for them.
  const unknown = (p: number) => chance(r, p);
  const known = {
    subcategory: !unknown(0.04), color: !unknown(0.02), secondaryColors: secondary.length > 0 && !unknown(0.1), printColors: false, fit: false, pattern: !unknown(0.06),
    material: !unknown(0.09), warmth: !unknown(0.06), formality: !unknown(0.07), waterproof: waterproof !== null,
    length: length !== null && !unknown(0.1), seasons: !unknown(0.1), styleTags: !unknown(0.12), layer: spec.layer !== null, detail: !unknown(0.08), lettering: false,
  } satisfies Record<Attribute, boolean>;
  const prov: Provenance = {};
  for (const attribute of Object.keys(known) as Attribute[]) {
    if (known[attribute]) prov[attribute] = weighted(r, PROVENANCE_WEIGHTS[ATTRIBUTE_GROUP[attribute]]);
  }

  const name = composeName(spec, form, colour, pattern);
  const key = `d-${String(index).padStart(4, "0")}-${kind}`;
  const seasons = pick(r, spec.seasons);
  const tagCount = intBetween(r, 1, 2);
  return {
    key, synthetic: true, name, category: spec.category, layer: spec.layer,
    subcategory: known.subcategory ? form.sub : null,
    colorName: known.color ? colour.name : null, colorHex: known.color ? hex : null,
    pattern: known.pattern ? pattern : null, material: known.material ? material : null,
    warmth: known.warmth ? warmth : null, formality: known.formality ? formality : null, waterproof, length: known.length ? length : null,
    seasons: known.seasons ? seasons : [], styleTags: known.styleTags ? shuffle(r, spec.tags).slice(0, tagCount) : [],
    provenance: prov, neverWear: false, detail: known.detail ? detail : "",
    secondaryColors: known.secondaryColors ? secondary : [], priceCents,
    photo: makePhoto(kind, spec, form, hex, r, {
      pattern, color2, color3, flags,
      patternAngle: pattern === "Streifen" ? (spec.category === "top" && spec.layer === "mid" ? 90 : pick(r, [0, 90])) : 0,
      patternScale: pattern === "Streifen" ? between(r, 0.6, 1.2) : between(r, 0.8, 1.3),
    }),
  };
}

// ---------------------------------------------------------------- distribution

/** Largest remainder rounding, so shares always add up to the requested total. */
function quotas(total: number, weights: Map<Kind, number>): Map<Kind, number> {
  const sum = [...weights.values()].reduce((n, w) => n + w, 0);
  const raw = [...weights].map(([k, w]) => ({ k, exact: sum === 0 ? 0 : (w / sum) * total }));
  const result = new Map(raw.map(({ k, exact }) => [k, Math.floor(exact)] as const));
  let left = total - [...result.values()].reduce((n, v) => n + v, 0);
  for (const { k } of [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left-- <= 0) break;
    result.set(k, result.get(k)! + 1);
  }
  return result;
}

const BLACK_PULLOVER_DETAILS = ["Rundhals · gerippter Saum", "Rundhals · glatter Saum", "Rundhals · Zopfmuster", "Rundhals · Ellbogenpatches", "Rundhals · Seitenschlitze", "Rundhals · Raglanärmel"];
const WHITE_TSHIRT_DETAILS = ["Rundhals · schmaler Kragen", "Rundhals · Brusttasche", "Rundhals · Saumschlitz"];

/**
 * Deterministic wardrobe of `count` pieces. The first 24 are the curated morning set. Everything after that is
 * generated from `seed`, including groups of near-identical items that differ only in their detail.
 */
/** The clothes below are described in German. The database holds ids, so the known words become ids at the end. */
const { vocabulary } = JSON.parse(readFileSync("messages/de.json", "utf8")) as { vocabulary: Record<"colors" | "patterns" | "materials" | "seasons", Record<string, string>> };
const PATTERN_IDS: Record<PatternName, string> = { Uni: "plain", Streifen: "striped", Karo: "checked", Blumen: "floral" };
const idFor = (kind: keyof typeof vocabulary, word: string) => Object.entries(vocabulary[kind]).find(([, label]) => label.toLowerCase() === word.toLowerCase())?.[0] ?? word;

export const createWardrobe = (count: number, seed: number): DemoItem[] => drawWardrobe(count, seed).map((item) => ({
  ...item, colorName: item.colorName && idFor("colors", item.colorName), pattern: item.pattern && PATTERN_IDS[item.pattern as PatternName], material: item.material && idFor("materials", item.material),
  seasons: item.seasons.map((s) => idFor("seasons", s)), secondaryColors: item.secondaryColors.map((c) => ({ ...c, name: idFor("colors", c.name) })),
}));

function drawWardrobe(count: number, seed: number): DemoItem[] {
  const curated = curatedSpecs.map(toCurated);
  if (count <= curated.length) return curated.slice(0, Math.max(0, count));
  const r = mulberry32(seed) as Rng;

  const remaining = count - curated.length;
  const have = new Map<Kind, number>();
  for (const item of curated) have.set(item.photo.kind, (have.get(item.photo.kind) ?? 0) + 1);
  const wanted = new Map(KINDS.map((k) => [k, Math.max(0, SPECS[k].share * count - (have.get(k) ?? 0))] as const));
  const plan = quotas(remaining, wanted);

  const items: DemoItem[] = [];
  let index = curated.length;
  const twinCount = (k: Kind) => {
    const quota = plan.get(k) ?? 0;
    return quota >= 12 ? 6 : Math.ceil(quota / 2);
  };
  // Near-identical twins first, so they are always part of small wardrobes too.
  for (let i = 0; i < Math.min(twinCount("rundhals"), plan.get("rundhals") ?? 0); i++) {
    const item = generate("rundhals", r, index++, { colour: COLOUR.schwarz, detail: BLACK_PULLOVER_DETAILS[i % BLACK_PULLOVER_DETAILS.length], hexJitter: 1 });
    item.name = "Schwarzer Wollpullover";
    item.material = "Wolle";
    item.photo.pattern = "Uni";
    item.photo.color2 = null;
    item.pattern = "Uni";
    item.secondaryColors = [];
    item.photo.texture = "strick";
    item.photo.light = i % 2 === 0 ? 0.52 : 0.62;
    item.photo.scene = i % 3 === 2 ? "bett" : "boden";
    item.photo.sceneColor = i % 3 === 2 ? "#2C2E33" : "#3A322C";
    item.photo.sceneColor2 = item.photo.sceneColor;
    items.push(item);
  }
  plan.set("rundhals", Math.max(0, (plan.get("rundhals") ?? 0) - Math.min(twinCount("rundhals"), plan.get("rundhals") ?? 0)));
  for (let i = 0; i < Math.min(3, Math.ceil((plan.get("tshirt") ?? 0) / 3)); i++) {
    const item = generate("tshirt", r, index++, { colour: COLOUR.weiss, detail: WHITE_TSHIRT_DETAILS[i % WHITE_TSHIRT_DETAILS.length], hexJitter: 1 });
    item.name = "Weißes T-Shirt";
    item.material = "Baumwolle";
    item.photo.pattern = "Uni";
    item.photo.color2 = null;
    item.pattern = "Uni";
    item.secondaryColors = [];
    items.push(item);
    plan.set("tshirt", Math.max(0, (plan.get("tshirt") ?? 0) - 1));
  }

  const kinds: Kind[] = [];
  for (const [k, n] of plan) for (let i = 0; i < n; i++) kinds.push(k);
  for (const kind of shuffle(r, kinds)) items.push(generate(kind, r, index++));

  // Twin items were generated with their own keys; guarantee order and uniqueness.
  return [...curated, ...items].slice(0, count);
}
