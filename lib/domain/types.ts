export const ITEM_CATEGORIES = ["top", "pants", "skirt", "dress", "outerwear", "shoes", "accessory"] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type Availability = "available" | "laundry" | "lent";

/** Body positions. `outer` is the only one that is taken off during the day. */
export const SLOTS = ["top", "mid", "outer", "bottom", "dress", "shoes", "accessory"] as const;
export type Slot = (typeof SLOTS)[number];

export type SecondaryColor = { name: string; hex: string };
/** Visible part of the photo in fractions of its width and height. */
export type Crop = { x: number; y: number; width: number; height: number };
/** Smaller parts are too blurry to be a preview. */
export const MIN_CROP = 0.1;

export const ATTRIBUTES = [
  "subcategory", "color", "secondaryColors", "pattern", "material", "warmth", "formality", "waterproof", "length",
  "seasons", "styleTags", "layer", "detail", "lettering",
] as const;
export type Attribute = (typeof ATTRIBUTES)[number];
/** Where a value comes from. A missing entry means: nobody knows. */
export type Certainty = "confirmed" | "recognized" | "estimated";
export type Provenance = Partial<Record<Attribute, Certainty>>;

/** What the engine knows about a garment. `null` always means unknown, never "no". */
export type Garment = {
  id: string;
  name: string;
  category: ItemCategory;
  layer: "base" | "mid" | null;
  subcategory: string | null;
  colorName: string | null;
  colorHex: string | null;
  pattern: string | null;
  material: string | null;
  warmth: number | null;
  formality: number | null;
  waterproof: boolean | null;
  length: "short" | "regular" | "long" | null;
  seasons: string[];
  styleTags: string[];
  provenance: Provenance;
  availability: Availability;
  neverWear: boolean;
  wearCount: number;
  lastWornOn: string | null;
};

export type Worn = { slot: Slot; itemId: string };
export type Look = Worn[];

export type PairRelation = "fits_over" | "not_over" | "never_together";
export type PairFact = { itemA: string; itemB: string; relation: PairRelation };

export function slotOf(garment: Pick<Garment, "category" | "layer">): Slot {
  switch (garment.category) {
    case "top":
      return garment.layer === "mid" ? "mid" : "top";
    case "pants":
    case "skirt":
      return "bottom";
    case "dress":
      return "dress";
    case "outerwear":
      return "outer";
    case "shoes":
      return "shoes";
    case "accessory":
      return "accessory";
  }
}

export const comboKey = (itemIds: Iterable<string>) => [...itemIds].sort().join("+");
export const lookKey = (look: Look) => comboKey(look.map((w) => w.itemId));
export const itemIn = (look: Look, slot: Slot) => look.find((w) => w.slot === slot)?.itemId;
export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];
