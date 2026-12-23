import { THEMES, type ThemeId } from "./registry";

/** Served from public/fonts, never from another host. Changed files need a new folder name, because browsers keep these for a year. */
const FOLDER = "/fonts/v1";
/** The files with Latin letters. themes/fonts.css declares them and adds Latin Extended, which the browser loads only when a text needs it. */
export const FONT_FILES: Record<string, readonly string[]> = {
  Anton: ["anton-latin"],
  "Barlow Condensed": ["barlow-condensed-600-latin", "barlow-condensed-700-latin"],
  Inter: ["inter-latin"],
  "JetBrains Mono": ["jetbrains-mono-latin"],
  "Playfair Display": ["playfair-display-latin"],
  "DM Sans": ["dm-sans-latin"],
  "Cormorant Garamond": ["cormorant-garamond-latin"],
  Manrope: ["manrope-latin"],
  Fraunces: ["fraunces-latin"],
  "Nunito Sans": ["nunito-sans-latin"],
  "Space Grotesk": ["space-grotesk-latin"],
  Sora: ["sora-latin"],
  // Only for the name in the logo, the same in every theme.
  "Exo 2": ["exo-2-latin"],
};

/** What a page in this theme needs at once. The fonts of the other themes load when somebody looks at them. */
export const fontsToPreload = (theme: ThemeId): string[] =>
  [...new Set(["Exo 2", ...Object.values(THEMES[theme].fonts)])].flatMap((family) => FONT_FILES[family]).map((file) => `${FOLDER}/${file}.woff2`);
