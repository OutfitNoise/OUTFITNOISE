import { COLORS } from "@/lib/domain/labels";
import { OMITTABLE } from "@/lib/domain/rating";

type Option = readonly [value: string, label: string];
type Base = { key: string; label: string; hint?: string; /** Sits behind "Mehr angeben". */ more?: boolean; /** Leaves the server only when the person allows it. */ body?: boolean };
export type Question = Base & (
  | { kind: "text" | "area"; max: number; placeholder?: string }
  | { kind: "number"; unit: string; min: number; max: number }
  | { kind: "one"; options: readonly Option[] }
  | { kind: "scale"; options: readonly Option[] }
  | { kind: "many"; options: readonly string[]; own?: boolean }
  /** Pick a mark, then tap what it applies to. Marks in `single` fit one entry only. */
  | { kind: "marks"; marks: readonly Option[]; single?: string; options: readonly string[]; own?: boolean; look?: "color" | "pattern" | "fit" }
  | { kind: "toggle" }
  | { kind: "sizes" }
);
export type Step = { id: string; title: string; intro: string; questions: readonly Question[] };

const same = (...labels: string[]): Option[] => labels.map((l) => [l, l]);
const LIKES = [["like", "Mag ich"], ["some", "Gelegentlich"], ["avoid", "Meide ich"]] as const;
export const SIZE_KINDS = ["Oberteile", "Hosen", "Kleider und Röcke", "Jacken", "Schuhe"] as const;

/** Plurals and compounds people tick, and how such a garment is called in the wardrobe. */
export const GARMENT_TERMS: Record<string, string[]> = {
  "T-Shirts": ["t-shirt"], "Graphic Shirts": ["graphic shirt", "print-shirt"], Bandshirts: ["bandshirt"], Hemden: ["hemd"], Blusen: ["bluse"], Hoodies: ["hoodie", "kapuzenpullover"],
  "Zip-Hoodies": ["zip-hoodie"], Sweatshirts: ["sweatshirt"], Pullover: ["pullover"], Jacken: ["jacke"], Mäntel: ["mantel"], Westen: ["weste"], Jeans: ["jeans"],
  "Cargo-Hosen": ["cargohose", "cargo-hose"], Stoffhosen: ["stoffhose", "chino"], Shorts: ["shorts"], Röcke: ["rock"], Kleider: ["kleid"], Sneaker: ["sneaker"], Boots: ["boots", "stiefel"],
};

/** Every question of the style profile. The wizard, the validation, the summary and the AI context all read this list. */
export const STEPS: readonly Step[] = [
  {
    id: "du", title: "Über dich", intro: "Alles ist freiwillig. Größe, Gewicht, Alter und Geschlecht bleiben auf deinem Server, solange du sie unten nicht freigibst.",
    questions: [
      { key: "displayName", kind: "text", label: "Wie heißt du?", max: 60 },
      { key: "sizes", kind: "sizes", label: "Deine Größen", hint: "Je Kategorie, auf Wunsch auch je Marke.", body: true },
      { key: "height", kind: "number", label: "Körpergröße", unit: "cm", min: 80, max: 250, body: true },
      { key: "ageGroup", kind: "one", label: "Alter", options: same("unter 18", "18–24", "25–34", "35–44", "45–54", "55–64", "ab 65"), body: true, more: true },
      { key: "gender", kind: "one", label: "Geschlecht", options: same("Frau", "Mann", "Nicht-binär", "Anders"), body: true, more: true },
      { key: "genderText", kind: "text", label: "In deinen Worten", max: 80, body: true, more: true },
      { key: "pronouns", kind: "text", label: "Pronomen", max: 40, body: true, more: true },
      { key: "weight", kind: "number", label: "Gewicht", unit: "kg", min: 25, max: 300, body: true, more: true },
      { key: "bodyShape", kind: "text", label: "Deine Körperform, wie du sie beschreibst", max: 120, body: true, more: true },
      { key: "special", kind: "area", label: "Was sollte Kleidung bei dir berücksichtigen?", max: 300, placeholder: "lange Arme, Rollstuhl, Wollallergie", body: true, more: true },
      { key: "comfort", kind: "area", label: "Was muss bequem sein?", max: 300, body: true, more: true },
      { key: "shareBodyData", kind: "toggle", label: "Diese Angaben an meinen KI-Anbieter geben", hint: "Gilt für Größen, Körpergröße, Gewicht, Alter, Geschlecht und alles zum Körper. Ausgeschaltet verlassen sie deinen Server nicht." },
    ],
  },
  {
    id: "stil", title: "Dein Stil", intro: "Mehrere Richtungen passen zusammen. Wähle oben eine Markierung und tippe dann auf die Stile.",
    questions: [
      {
        key: "styles", kind: "marks", label: "Stilrichtungen", own: true, single: "main", marks: [["main", "Hauptstil"], ["often", "Oft"], ["some", "Manchmal"], ["avoid", "Nicht meins"]],
        options: ["Streetwear", "Casual", "Smart Casual", "Business", "Business Casual", "Minimalist", "Classic", "Alternative", "Soft Alternative", "Metalcore", "Punk", "Gothic", "Grunge", "Skate", "Workwear", "Techwear", "Vintage", "Y2K", "Outdoor", "Sporty", "Dark Academia", "Old Money", "Luxury", "Bohemian", "Preppy", "Rock", "Emo", "Avantgarde"],
      },
      { key: "styleText", kind: "area", label: "So ziehst du dich heute an", max: 600 },
      { key: "direction", kind: "area", label: "So möchtest du dich entwickeln", max: 400 },
    ],
  },
  {
    id: "farben", title: "Deine Farben", intro: "Nicht markierte Farben gelten als neutral.",
    questions: [
      { key: "colors", kind: "marks", label: "Farben", look: "color", marks: [["like", "Liebste"], ["often", "Trage ich oft"], ["some", "Gelegentlich"], ["avoid", "Meide ich"]], options: COLORS.map(([name]) => name), own: true },
      { key: "contrast", kind: "scale", label: "Farben zusammen", options: [["-2", "Fast nur Ton in Ton"], ["-1", "Eher ruhig"], ["0", "Beides"], ["1", "Eher kontrastreich"], ["2", "Kräftige Kontraste"]] },
      { key: "patterns", kind: "marks", label: "Muster", look: "pattern", marks: LIKES, options: ["uni", "gestreift", "kariert", "gepunktet", "geblümt", "Print", "Camouflage", "Batik"] },
      { key: "palette", kind: "one", label: "Am liebsten", options: same("Einfarbig", "Wenige Farben", "Farbenfroh"), more: true },
      { key: "newColors", kind: "one", label: "Neue Farben", options: same("Lieber nicht", "Als Akzent", "Gern"), more: true },
      { key: "accents", kind: "many", label: "Akzentfarben", options: COLORS.map(([name]) => name), more: true },
      { key: "colorCombos", kind: "text", label: "Lieblingskombinationen", max: 200, placeholder: "Schwarz mit Oliv", more: true },
    ],
  },
  {
    id: "schnitt", title: "Schnitt und Kleidung", intro: "Was du meidest, schlagen wir seltener vor. Was du nie trägst, steht in den Einstellungen.",
    questions: [
      { key: "fits", kind: "marks", label: "Passform", look: "fit", marks: LIKES, options: ["Slim", "Regular", "Straight", "Relaxed", "Oversized", "Baggy", "Cropped", "Tailored"] },
      { key: "garments", kind: "marks", label: "Kleidungsstücke", marks: LIKES, options: Object.keys(GARMENT_TERMS), own: true },
      { key: "materials", kind: "marks", label: "Materialien", marks: LIKES, options: ["Baumwolle", "Leinen", "Wolle", "Kaschmir", "Seide", "Denim", "Leder", "Kunstleder", "Cord", "Fleece", "Polyester", "Viskose"], own: true, more: true },
      { key: "fabricWeight", kind: "one", label: "Stoffstärke", options: same("Leicht", "Mittel", "Schwer"), more: true },
      { key: "layering", kind: "one", label: "Schichten", options: same("Lieber wenige", "Manchmal", "Gern mehrere"), more: true },
      { key: "trouserLength", kind: "one", label: "Hosenlänge", options: same("Kurz", "Knöchelfrei", "Regulär", "Lang mit Falten"), more: true },
      { key: "silhouettes", kind: "many", label: "Silhouetten", options: ["Gerade", "Oben weit, unten schmal", "Oben schmal, unten weit", "Durchgehend weit", "Tailliert"], more: true },
      { key: "emphasize", kind: "text", label: "Das darf betont sein", max: 120, body: true, more: true },
      { key: "deemphasize", kind: "text", label: "Das lieber nicht", max: 120, body: true, more: true },
    ],
  },
  {
    id: "accessoires", title: "Accessoires", intro: "Was du gern trägst und was nicht.",
    questions: [
      { key: "accessories", kind: "marks", label: "Was trägst du?", marks: LIKES, own: true, options: ["Halsketten", "Armbänder", "Ringe", "Ohrringe", "Piercings", "Uhren", "Gürtel", "Caps", "Beanies", "Sonnenbrillen", "Brillen", "Taschen", "Rucksäcke", "Schals", "Socken"] },
      { key: "metals", kind: "many", label: "Material", options: ["Silber", "Gold", "Roségold", "Schwarz", "Leder", "Holz", "Perlen"], own: true },
      { key: "jewelry", kind: "one", label: "Schmuck", options: same("Dezent", "Mal so, mal so", "Auffällig") },
      { key: "chainWidth", kind: "one", label: "Kettenstärke", options: same("Fein", "Mittel", "Kräftig"), more: true },
      { key: "chainLength", kind: "one", label: "Kettenlänge", options: same("Eng am Hals", "Schlüsselbein", "Brust"), more: true },
      { key: "accessoryCount", kind: "one", label: "Gleichzeitig", options: same("Keine", "1–2", "3–4", "5 und mehr"), more: true },
      { key: "accessoryCombos", kind: "text", label: "Lieblingskombinationen", max: 200, more: true },
    ],
  },
  {
    id: "kultur", title: "Musik und Kultur", intro: "Nur ein möglicher Einfluss auf deinen Stil. Wir schließen daraus nichts über dich.",
    questions: [
      { key: "genres", kind: "many", label: "Musik", own: true, options: ["Metalcore", "Deathcore", "Hardcore", "Metal", "Punk", "Rock", "Alternative", "Indie", "Hip-Hop", "Rap", "Techno", "Electronic", "Pop", "Jazz", "Klassik"] },
      { key: "artists", kind: "text", label: "Bands und Künstler", max: 300 },
      { key: "icons", kind: "text", label: "Stilvorbilder und Inspiration", max: 300 },
      { key: "subcultures", kind: "text", label: "Subkulturen", max: 200, more: true },
      { key: "aesthetics", kind: "text", label: "Ästhetik, die du magst", max: 200, more: true },
      { key: "hobbies", kind: "text", label: "Interessen und Hobbys", max: 300, more: true },
    ],
  },
  {
    id: "alltag", title: "Dein Alltag", intro: "Damit Vorschläge zu deinen Tagen passen.",
    questions: [
      { key: "life", kind: "marks", label: "Wofür ziehst du dich an?", own: true, marks: [["often", "Oft"], ["some", "Manchmal"]], options: ["Büro", "Homeoffice", "Freizeit", "Sport", "Spaziergänge", "Konzerte", "Festivals", "Familienfeiern", "Restaurant", "Dates", "Reisen", "Draußen aktiv"] },
      { key: "commute", kind: "one", label: "Meistens unterwegs", options: [["bike", "Mit dem Rad"], ["walk", "Zu Fuß"], ["transit", "Bus und Bahn"], ["car", "Mit dem Auto"]] },
      { key: "temperature", kind: "one", label: "Dir ist schnell", options: [["cold", "Kalt"], ["normal", "Weder noch"], ["warm", "Warm"]] },
      { key: "dresscode", kind: "one", label: "Dresscode bei der Arbeit", options: same("Keiner", "Leger", "Gepflegt", "Förmlich", "Arbeitskleidung"), more: true },
      { key: "job", kind: "text", label: "Beruflicher Alltag", max: 200, more: true },
      { key: "movement", kind: "one", label: "Bewegungsfreiheit", options: same("Egal", "Wichtig", "Sehr wichtig"), more: true },
      { key: "comfortPriority", kind: "scale", label: "Bequem oder schick?", options: [["1", "Vor allem bequem"], ["2", "Eher bequem"], ["3", "Beides"], ["4", "Eher schick"], ["5", "Vor allem schick"]], more: true },
      { key: "morning", kind: "one", label: "Zeit am Morgen", options: same("Unter 2 Minuten", "Etwa 5 Minuten", "Ich nehme mir Zeit"), more: true },
      { key: "changes", kind: "one", label: "Umziehen am Tag", options: same("Nie", "Manchmal", "Oft"), more: true },
    ],
  },
  {
    id: "ziele", title: "Deine Ziele", intro: "Was soll sich verändern?",
    questions: [
      { key: "goals", kind: "marks", label: "Ziele", own: true, marks: [["main", "Am wichtigsten"], ["also", "Auch"]], options: ["Eigenen Stil finden", "Stil verbessern", "Mutiger werden", "Erwachsener wirken", "Alternativer wirken", "Eleganter wirken", "Professioneller wirken", "Mehr Abwechslung", "Vorhandenes besser nutzen", "Weniger kaufen", "Nachhaltiger leben", "Capsule Wardrobe", "Signature Look", "Selbstbewusster auftreten", "Fehlkäufe vermeiden"] },
    ],
  },
  {
    id: "einkauf", title: "Einkaufen", intro: "Vorschläge kommen immer zuerst aus deinem Closet.",
    questions: [
      { key: "shopping", kind: "toggle", label: "Kaufideen erlauben", hint: "Ausgeschaltet nennt die KI nur Teile, die du schon hast, und erfährt nichts über dein Einkaufen." },
      { key: "brands", kind: "marks", label: "Marken", marks: [["like", "Mag ich"], ["avoid", "Lehne ich ab"]], options: [], own: true },
      { key: "price", kind: "one", label: "Preisklasse", options: same("Günstig", "Mittel", "Hochwertig", "Luxus"), more: true },
      { key: "budget", kind: "number", label: "Budget im Monat", unit: "€", min: 0, max: 100000, more: true },
      { key: "secondhand", kind: "one", label: "Secondhand", options: same("Nein", "Auch", "Am liebsten"), more: true },
      { key: "sustainability", kind: "one", label: "Nachhaltigkeit", options: same("Egal", "Wichtig", "Sehr wichtig"), more: true },
      { key: "quality", kind: "one", label: "Qualität", options: same("Hauptsache günstig", "Gutes Verhältnis", "Soll Jahre halten"), more: true },
      { key: "frequency", kind: "one", label: "Du kaufst", options: same("Selten", "Einige Male im Jahr", "Jeden Monat"), more: true },
      { key: "newBrands", kind: "one", label: "Neue Marken", options: same("Lieber Bekanntes", "Gern"), more: true },
    ],
  },
  {
    id: "ki", title: "So spricht Noise AI", intro: "Gilt, wenn du einen KI-Anbieter eingerichtet hast.",
    questions: [
      { key: "tone", kind: "one", label: "Ton", options: same("Direkt und ehrlich", "Konstruktiv", "Motivierend", "Zurückhaltend", "Kritisch", "Locker", "Professionell") },
      { key: "length", kind: "one", label: "Länge", options: same("Kurz", "Normal", "Ausführlich") },
      { key: "experiment", kind: "scale", label: "Wie mutig dürfen Vorschläge sein?", options: [["1", "Sehr konservativ"], ["2", "Leicht experimentierfreudig"], ["3", "Offen für Neues"], ["4", "Sehr experimentierfreudig"], ["5", "Überrasch mich"]] },
      { key: "focus", kind: "one", label: "Schwerpunkt", options: same("Das ganze Outfit", "Jedes Teil einzeln", "Beides") },
      { key: "omit", kind: "many", label: "Weglassen", hint: "Das willst du in einer Beurteilung nicht lesen.", options: OMITTABLE, more: true },
      { key: "tasteFirst", kind: "toggle", label: "Vorlieben stärker gewichten", hint: "Dein Geschmack zählt mehr als übliche Stilregeln.", more: true },
      { key: "newStyles", kind: "toggle", label: "Neue Stilrichtungen vorschlagen", hint: "Auch Looks, die du noch nicht als deinen Stil genannt hast.", more: true },
    ],
  },
];
export const QUESTIONS = STEPS.flatMap((s) => s.questions);
