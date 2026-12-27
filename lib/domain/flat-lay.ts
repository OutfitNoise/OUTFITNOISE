import type { Garment, ItemCategory, Slot } from "@/lib/domain/types";

/** Where an accessory is worn, from head to foot. */
export const PLACES = ["head", "neck", "hands", "waist", "carried", "feet"] as const;
export type Place = (typeof PLACES)[number];
const WORDS: [Place, RegExp][] = [
  ["neck", /kette|halsband|halstuch|schal|krawatte|fliege|necklace|\bchain|choker|scarf|\btie\b|bandana|pendant/i],
  ["head", /mütze|kappe|caps?\b|hut\b|beanie|\bhat\b|brille|glasses|stirnband|headband|haar|\bhair|ohrring|earring|piercing|creole|\bhoop/i],
  ["carried", /tasche|beutel|rucksack|\bbag|tote|backpack|purse|clutch/i],
  ["waist", /gürtel|\bbelt|hosenträger|suspenders/i],
  ["feet", /socke|strumpf|strümpfe|\bsocks?\b|stockings|tights/i],
  ["hands", /uhr\b|armband|armreif|\bring|handschuh|watch|bracelet|bangle|cuff|glove/i],
];
/** Unknown kinds lie with the things for the hands, in the middle. A belt bag is a bag. */
export const placeOf = (g: Pick<Garment, "name" | "subcategory">): Place => {
  for (const words of [g.subcategory, g.name]) {
    const place = words && WORDS.find(([, pattern]) => pattern.test(words))?.[0];
    if (place) return place;
  }
  return "hands";
};
const SHORTS = /shorts|bermuda|kurze hose/i;
/** Trousers that end above the knee. They take less room than long ones. */
export const isShort = (g: Pick<Garment, "name" | "subcategory" | "category" | "length">): boolean =>
  (g.category === "pants" || g.category === "skirt" || g.category === "dress") && (g.length === "short" || SHORTS.test(g.subcategory ?? g.name));

export type Laid = { slot: Slot; category: ItemCategory; long: boolean; short: boolean; place: Place | null };
/** In percent of an area that is six wide and seven high. */
export type Box = { left: number; top: number; width: number; height: number; align: "top" | "center" | "bottom" };
export const LAY_RATIO = 6 / 7;

const GAP = 1.5;
/** So many small things next to each other are still large enough to tell apart and to tap. */
const PER_ROW = 2;
const [SMALL, SHOES] = [21, 22];

/**
 * Lays the pieces of one look out as on a table, in the order of the body: head above, then the upper body with the outer
 * layer on the left, trousers below it, shoes at the bottom, small things where they are worn. Nothing covers anything.
 * The places depend on the kind of a piece only, never on its picture, so that another pair of shoes moves nothing else.
 */
export function flatLay(pieces: readonly Laid[]): Box[] {
  const boxes = new Map<Laid, Box>();
  const all = (slot: Slot) => pieces.filter((p) => p.slot === slot);
  const [dress] = all("dress");
  const uppers = (["outer", "mid", "top"] as const).flatMap(all);
  const bottoms = all("bottom");
  const shoes = all("shoes");
  const small = PLACES.flatMap((place) => all("accessory").filter((p) => (p.place ?? "hands") === place));

  // With only one thing for the upper body and nothing small, the middle belongs to it.
  const alone = !dress && uppers.length < 2 && small.length === 0;
  const wide = alone || (!dress && uppers.length < 2) ? 58 : 50;

  // On the left: the dress, or the outermost layer above the trousers.
  if (dress) boxes.set(dress, { left: 0, top: 0, width: 50, height: dress.long ? 100 : dress.short ? 72 : 86, align: "top" });
  const first = dress ? undefined : uppers[0];
  const [bottom] = bottoms;
  const coat = first?.slot === "outer" && first.long;
  const waist = first ? (coat ? 54 : 44) : 0;
  if (first) boxes.set(first, alone ? { left: 11, top: 0, width: 78, height: waist, align: "center" } : { left: 0, top: 0, width: wide, height: waist, align: "center" });
  if (bottom) {
    const room = 100 - waist - GAP;
    const height = bottom.short ? Math.min(room, 36) : bottom.category === "skirt" && !bottom.long ? Math.min(room, 44) : room;
    boxes.set(bottom, { left: alone ? 14 : (wide - 46) / 2, top: waist + GAP, width: 46, height, align: "top" });
  }

  // On the right, from top to bottom: head and neck, the inner layers, what else is small, the shoes.
  const inner = dress ? uppers : uppers.slice(1);
  const upperSmall = small.filter((p) => p.place === "head" || p.place === "neck");
  const lowerSmall = small.filter((p) => !upperSmall.includes(p));
  const rows = (list: Laid[]) => Array.from({ length: Math.ceil(list.length / PER_ROW) }, (_, i) => list.slice(i * PER_ROW, (i + 1) * PER_ROW));
  const stack: { pieces: Laid[]; height: number; align: Box["align"] }[] = [
    ...rows(upperSmall).map((row) => ({ pieces: row, height: SMALL, align: "center" as const })),
    ...inner.map((piece) => ({ pieces: [piece], height: piece.slot === "outer" && piece.long ? 54 : inner.length > 1 ? 36 : 42, align: "center" as const })),
    ...rows(lowerSmall).map((row) => ({ pieces: row, height: SMALL, align: "center" as const })),
    ...(shoes.length ? [{ pieces: shoes, height: SHOES, align: "bottom" as const }] : []),
  ];
  const [left, width] = alone ? [60, 40] : [wide + GAP, 100 - wide - GAP];
  const needed = stack.reduce((sum, row) => sum + row.height, 0) + GAP * Math.max(0, stack.length - 1);
  const scale = Math.min(1, 100 / needed);
  // What is left over goes between the rows, so that the shoes always stand at the bottom.
  const space = stack.length > 1 ? (100 - needed * scale) / (stack.length - 1) : 0;
  let top = stack.length === 1 && shoes.length ? 100 - stack[0].height * scale : 0;
  for (const row of stack) {
    const cell = width / row.pieces.length;
    row.pieces.forEach((piece, i) => boxes.set(piece, { left: left + i * cell, top, width: cell - (i < row.pieces.length - 1 ? GAP : 0), height: row.height * scale, align: row.align }));
    top += (row.height + GAP) * scale + space;
  }

  // The builder allows incomplete looks. Whatever has no place yet lies in the middle.
  return pieces.map((piece) => boxes.get(piece) ?? { left: 25, top: 25, width: 50, height: 50, align: "center" });
}
