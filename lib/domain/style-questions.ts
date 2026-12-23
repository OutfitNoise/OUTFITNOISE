import { COLOR_IDS, MATERIALS, PATTERNS } from "@/lib/domain/labels";
import { OMITTABLE } from "@/lib/domain/rating";
import { BOTTOM_FITS, TOP_FITS } from "@/lib/domain/types";
import type { VocabularyKind } from "@/lib/domain/words";

type Base = { key: string; /** Sits behind "Tell us more". */ more?: boolean; /** Leaves the server only when the person allows it. */ body?: boolean };
/** Options and marks are ids. Labels live in messages/<locale>.json below styleProfile; colours, patterns and materials below vocabulary. */
export type Question = Base & (
  | { kind: "text" | "area"; max: number }
  | { kind: "number"; unit: "cm" | "kg" | "eur"; min: number; max: number }
  | { kind: "one"; options: readonly string[] }
  | { kind: "scale"; options: readonly string[] }
  | { kind: "many"; options: readonly string[]; own?: boolean; words?: VocabularyKind }
  /** Pick a mark, then tap what it applies to. */
  | { kind: "marks"; marks: readonly string[]; options: readonly string[]; own?: boolean; look?: "color" | "pattern" | "fitTop" | "fitBottom"; words?: VocabularyKind }
  | { kind: "toggle" }
  | { kind: "sizes" }
);
export type Step = { id: string; questions: readonly Question[] };

const LIKES = ["like", "some", "avoid"] as const;
export const SIZE_KINDS = ["tops", "trousers", "dresses_skirts", "jackets", "shoes"] as const;

/** Answers people tick, and how such a garment is called in the wardrobe, in every language. Endings count: "jacke" fits "Regenjacke". */
export const GARMENT_TERMS: Record<string, string[]> = {
  t_shirts: ["t-shirt"], graphic_shirts: ["graphic shirt", "graphic tee", "print-shirt"], band_shirts: ["bandshirt", "band shirt", "band tee"], shirts: ["hemd", "button-up", "button-down", "dress shirt"],
  blouses: ["bluse", "blouse"],
  long_sleeves: ["longsleeve", "langarmshirt", "long sleeve", "long-sleeve"], tank_tops: ["tanktop", "tank top", "tank-top"], polo_shirts: ["poloshirt", "polohemd", "polo shirt"],
  turtlenecks: ["rollkragenpullover", "rolli", "turtleneck", "roll neck"], cardigans: ["cardigan", "strickjacke"], hoodies: ["hoodie", "kapuzenpullover"], zip_hoodies: ["zip-hoodie", "zip hoodie"], sweatshirts: ["sweatshirt"], sweaters: ["pullover", "sweater", "jumper"],
  blazers: ["blazer", "sakko", "suit jacket"], denim_jackets: ["jeansjacke", "denim jacket"], leather_jackets: ["lederjacke", "leather jacket", "biker jacket"], bomber_jackets: ["bomberjacke", "bomber jacket"],
  puffer_jackets: ["daunenjacke", "steppjacke", "puffer jacket", "down jacket"], parkas: ["parka"],
  jackets: ["jacke", "jacket"], coats: ["mantel", "coat"], vests: ["weste", "vest", "waistcoat", "gilet"], jeans: ["jeans"], cargo_trousers: ["cargohose", "cargo-hose", "cargo trousers", "cargo pants", "cargos"],
  cloth_trousers: ["stoffhose", "chino", "chinos", "dress trousers"], joggers: ["jogginghose", "jogger", "joggers", "sweatpants"], leggings: ["leggings", "leggins"], shorts: ["shorts"], skirts: ["rock", "skirt"], dresses: ["kleid", "dress"], sneakers: ["sneaker", "sneakers", "trainers"], boots: ["boots", "stiefel"],
  loafers: ["loafer", "loafers"], dress_shoes: ["oxford", "derby", "halbschuhe", "dress shoes"], heels: ["pumps", "high heels", "heels", "absatzschuhe"], sandals: ["sandalen", "sandals"],
};

/** Every question of the style profile. The wizard, the validation, the summary and the AI context all read this list. */
export const STEPS: readonly Step[] = [
  {
    id: "du",
    questions: [
      { key: "displayName", kind: "text", max: 60 },
      { key: "sizes", kind: "sizes", body: true },
      { key: "height", kind: "number", unit: "cm", min: 80, max: 250, body: true },
      { key: "ageGroup", kind: "one", options: ["under_18", "18–24", "25–34", "35–44", "45–54", "55–64", "65_plus"], body: true, more: true },
      { key: "gender", kind: "one", options: ["woman", "man", "non_binary", "other"], body: true, more: true },
      { key: "genderText", kind: "text", max: 80, body: true, more: true },
      { key: "pronouns", kind: "text", max: 40, body: true, more: true },
      { key: "weight", kind: "number", unit: "kg", min: 25, max: 300, body: true, more: true },
      { key: "bodyShape", kind: "text", max: 120, body: true, more: true },
      { key: "special", kind: "area", max: 300, body: true, more: true },
      { key: "comfort", kind: "area", max: 300, body: true, more: true },
      { key: "shareBodyData", kind: "toggle" },
    ],
  },
  {
    id: "stil",
    questions: [
      {
        key: "styles", kind: "marks", own: true, marks: ["main", "often", "some", "avoid"],
        options: ["Streetwear", "Casual", "Smart Casual", "Business", "Business Casual", "Minimalist", "Classic", "Alternative", "Soft Alternative", "Metalcore", "Punk", "Gothic", "Grunge", "Skate", "Workwear", "Techwear", "Vintage", "Y2K", "Outdoor", "Sporty", "Dark Academia", "Old Money", "Luxury", "Bohemian", "Preppy", "Rock", "Emo", "Avantgarde"],
      },
      { key: "styleText", kind: "area", max: 600 },
      { key: "direction", kind: "area", max: 400 },
    ],
  },
  {
    id: "farben",
    questions: [
      { key: "colors", kind: "marks", words: "colors", look: "color", marks: ["like", "often", "some", "avoid"], options: COLOR_IDS, own: true },
      { key: "contrast", kind: "scale", options: ["-2", "-1", "0", "1", "2"] },
      { key: "patterns", kind: "marks", words: "patterns", look: "pattern", marks: LIKES, options: PATTERNS, own: true },
      { key: "palette", kind: "many", options: ["one_color", "few_colors", "colorful"], more: true },
      { key: "newColors", kind: "one", options: ["rather_not", "as_accent", "gladly"], more: true },
      { key: "accents", kind: "many", words: "colors", options: COLOR_IDS, more: true },
      { key: "colorCombos", kind: "text", max: 200, more: true },
    ],
  },
  {
    id: "schnitt",
    questions: [
      { key: "fitsTop", kind: "marks", look: "fitTop", marks: LIKES, options: TOP_FITS, own: true },
      { key: "fitsBottom", kind: "marks", look: "fitBottom", marks: LIKES, options: BOTTOM_FITS, own: true },
      { key: "garments", kind: "marks", marks: LIKES, options: Object.keys(GARMENT_TERMS), own: true },
      { key: "materials", kind: "marks", words: "materials", marks: LIKES, options: MATERIALS, own: true, more: true },
      { key: "fabricWeight", kind: "many", options: ["light", "medium", "heavy"], more: true },
      { key: "layering", kind: "one", options: ["few", "sometimes", "several"], more: true },
      { key: "trouserLength", kind: "many", options: ["short", "ankle", "regular", "stacked"], more: true },
      { key: "silhouettes", kind: "many", options: ["straight", "wide_top", "wide_bottom", "wide", "waisted"], more: true },
      { key: "emphasize", kind: "text", max: 120, body: true, more: true },
      { key: "deemphasize", kind: "text", max: 120, body: true, more: true },
    ],
  },
  {
    id: "accessoires",
    questions: [
      { key: "accessories", kind: "marks", marks: LIKES, own: true, options: ["necklaces", "bracelets", "rings", "earrings", "piercings", "watches", "belts", "caps", "beanies", "sunglasses", "glasses", "bags", "backpacks", "scarves", "socks"] },
      { key: "metals", kind: "many", options: ["silver", "gold", "rose_gold", "black", "leather", "wood", "pearls"], own: true },
      { key: "jewelry", kind: "one", options: ["subtle", "mixed", "bold"] },
      { key: "chainWidth", kind: "many", options: ["fine", "medium", "chunky"], more: true },
      { key: "chainLength", kind: "many", options: ["choker", "collarbone", "chest"], more: true },
      { key: "accessoryCount", kind: "one", options: ["none", "1–2", "3–4", "5_plus"], more: true },
      { key: "accessoryCombos", kind: "text", max: 200, more: true },
    ],
  },
  {
    id: "kultur",
    questions: [
      {
        key: "genres", kind: "many", own: true,
        // From heavy to quiet, so that neighbours sound alike.
        options: [
          "Metalcore", "Deathcore", "Hardcore", "Post-Hardcore", "Metal", "heavy_metal", "thrash_metal", "death_metal", "black_metal", "doom_metal", "nu_metal", "progressive_metal", "Industrial",
          "Punk", "Pop-Punk", "Emo", "Ska", "Rock", "classic_rock", "hard_rock", "Grunge", "Shoegaze", "Alternative", "Indie", "Post-Punk", "new_wave", "Gothic", "Darkwave",
          "Hip-Hop", "Rap", "Trap", "Drill", "R&B", "Soul", "Funk", "Disco", "Techno", "House", "Trance", "drum_and_bass", "Dubstep", "Hardstyle", "Electronic", "Synthwave", "Hyperpop", "Ambient", "Lo-Fi",
          "Pop", "K-Pop", "Schlager", "Latin", "Reggaeton", "Afrobeats", "Reggae", "Dancehall", "Country", "Folk", "Singer-Songwriter", "Blues", "Jazz", "Classical", "Soundtracks",
        ],
      },
      { key: "artists", kind: "text", max: 300 },
      { key: "icons", kind: "text", max: 300 },
      { key: "subcultures", kind: "text", max: 200, more: true },
      { key: "aesthetics", kind: "text", max: 200, more: true },
      { key: "hobbies", kind: "text", max: 300, more: true },
    ],
  },
  {
    id: "alltag",
    questions: [
      { key: "life", kind: "marks", own: true, marks: ["often", "some"], options: ["office", "home_office", "leisure", "sport", "walks", "concerts", "festivals", "family", "restaurant", "dates", "travel", "outdoors"] },
      { key: "commute", kind: "one", options: ["bike", "walk", "transit", "car"] },
      { key: "temperature", kind: "one", options: ["cold", "normal", "warm"] },
      { key: "dresscode", kind: "many", options: ["none", "casual", "neat", "formal", "workwear"], more: true },
      { key: "job", kind: "text", max: 200, more: true },
      { key: "movement", kind: "one", options: ["any", "important", "very_important"], more: true },
      { key: "comfortPriority", kind: "scale", options: ["1", "2", "3", "4", "5"], more: true },
      { key: "morning", kind: "one", options: ["under_2", "about_5", "take_time"], more: true },
      { key: "changes", kind: "one", options: ["never", "sometimes", "often"], more: true },
    ],
  },
  {
    id: "ziele",
    questions: [
      { key: "goals", kind: "marks", own: true, marks: ["main", "also"], options: ["find_style", "improve_style", "bolder", "more_mature", "more_alternative", "more_elegant", "more_professional", "more_variety", "use_existing", "buy_less", "sustainable", "capsule_wardrobe", "signature_look", "more_confident", "fewer_mistakes"] },
    ],
  },
  {
    id: "einkauf",
    questions: [
      { key: "shopping", kind: "toggle" },
      { key: "brands", kind: "marks", marks: ["like", "avoid"], options: [], own: true },
      { key: "price", kind: "many", options: ["low", "medium", "high", "luxury"], more: true },
      { key: "budget", kind: "number", unit: "eur", min: 0, max: 100000, more: true },
      { key: "secondhand", kind: "one", options: ["no", "also", "preferred"], more: true },
      { key: "sustainability", kind: "one", options: ["any", "important", "very_important"], more: true },
      { key: "quality", kind: "one", options: ["cheap", "balanced", "lasting"], more: true },
      { key: "frequency", kind: "one", options: ["rarely", "yearly", "monthly"], more: true },
      { key: "newBrands", kind: "one", options: ["familiar", "gladly"], more: true },
    ],
  },
  {
    id: "ki",
    questions: [
      { key: "tone", kind: "many", options: ["direct", "constructive", "motivating", "reserved", "critical", "relaxed", "professional"] },
      { key: "length", kind: "one", options: ["short", "normal", "detailed"] },
      { key: "experiment", kind: "scale", options: ["1", "2", "3", "4", "5"] },
      { key: "focus", kind: "one", options: ["whole", "pieces", "both"] },
      { key: "omit", kind: "many", options: OMITTABLE, more: true },
      { key: "tasteFirst", kind: "toggle", more: true },
      { key: "newStyles", kind: "toggle", more: true },
    ],
  },
];
export const QUESTIONS = STEPS.flatMap((s) => s.questions);
