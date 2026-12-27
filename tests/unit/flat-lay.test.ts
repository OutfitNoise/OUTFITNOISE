import { describe, expect, it } from "vitest";
import { flatLay, isShort, placeOf, type Box, type Laid, type Place } from "@/lib/domain/flat-lay";

const piece = (slot: Laid["slot"], more: Partial<Laid> = {}): Laid => ({
  slot, category: { top: "top", mid: "top", outer: "outerwear", bottom: "pants", dress: "dress", shoes: "shoes", accessory: "accessory" }[slot] as Laid["category"], long: false, short: false, place: null, ...more,
});
const small = (place: Place) => piece("accessory", { place });
const [top, mid, outer, bottom, shoes] = (["top", "mid", "outer", "bottom", "shoes"] as const).map((slot) => piece(slot));
const LOOKS: Record<string, Laid[]> = {
  plain: [bottom, top, shoes], layered: [bottom, top, mid, shoes], jacket: [bottom, top, outer, shoes], everything: [bottom, top, mid, outer, shoes],
  coat: [bottom, top, piece("outer", { long: true }), shoes], shorts: [piece("bottom", { short: true }), top, shoes],
  dress: [piece("dress", { long: true }), outer, shoes, small("carried")], knit: [bottom, mid, shoes],
  accessories: [bottom, top, outer, shoes, small("head"), small("hands"), small("waist")],
  crowded: [bottom, top, mid, outer, shoes, small("head"), small("neck"), small("hands"), small("hands"), small("waist"), small("carried")],
};
const overlap = (a: Box, b: Box) => Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > 0.01 && Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > 0.01;

describe("flatLay", () => {
  it.each(Object.entries(LOOKS))("%s: every piece is inside, large enough and covered by none", (_, look) => {
    const boxes = flatLay(look);
    boxes.forEach((box, i) => {
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.top).toBeGreaterThanOrEqual(0);
      expect(box.left + box.width).toBeLessThanOrEqual(100.01);
      expect(box.top + box.height).toBeLessThanOrEqual(100.01);
      expect(Math.min(box.width, box.height), look[i].slot).toBeGreaterThan(10);
      expect(boxes.filter((other, j) => j !== i && overlap(box, other)), look[i].slot).toEqual([]);
    });
  });
  it("follows the body: head above the upper body, trousers below it, shoes at the bottom", () => {
    const look = LOOKS.accessories;
    const at = (wanted: Laid) => flatLay(look)[look.indexOf(wanted)];
    expect(at(look[4]).top).toBeLessThan(at(top).top);
    expect(at(bottom).top).toBeGreaterThanOrEqual(at(outer).top + at(outer).height);
    expect(at(top).top).toBeLessThan(at(look[6]).top);
    expect(at(shoes).top + at(shoes).height).toBeCloseTo(100);
    expect(Math.max(...flatLay(look).map((b) => b.top))).toBe(at(shoes).top);
  });
  it("draws small things smaller than clothes", () => {
    const boxes = flatLay(LOOKS.accessories);
    const area = ({ width, height }: Box) => width * height;
    for (const box of boxes.slice(4)) expect(area(box)).toBeLessThan(area(boxes[0]) / 2);
  });
});

describe("placeOf", () => {
  it.each<[string, Place]>([
    ["Beanie", "head"], ["Basecap", "head"], ["Sonnenbrille", "head"], ["Ohrringe", "head"], ["Silberkette", "neck"], ["Wollschal", "neck"], ["Armbanduhr", "hands"], ["Siegelring", "hands"],
    ["Ledergürtel", "waist"], ["Belt bag", "carried"], ["Umhängetasche", "carried"], ["Socken", "feet"], ["Etwas", "hands"],
  ])("%s lies at %s", (subcategory, place) => expect(placeOf({ name: "", subcategory })).toBe(place));
  it("believes the kind before the name", () => expect(placeOf({ name: "Kette mit Tasche", subcategory: "Rucksack" })).toBe("carried"));
  it("knows short trousers by their kind too", () => {
    expect(isShort({ name: "", subcategory: "Cargo-Shorts", category: "pants", length: null })).toBe(true);
    expect(isShort({ name: "Shorts-Shirt", subcategory: null, category: "top", length: "short" })).toBe(false);
  });
});
