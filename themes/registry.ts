import { blush } from "./blush/config";
import { chrome } from "./chrome/config";
import { earth } from "./earth/config";
import { noise } from "./noise/config";
import { pure } from "./pure/config";
import { APPEARANCE_MODES, type AppearanceMode, type ThemeDefinition } from "./types";
import { vogue } from "./vogue/config";

/** Every theme, in the order of the gallery. A new one needs a line here, one in index.css and its texts. See docs/design/themes.md. */
export const THEMES = { noise, blush, vogue, pure, earth, chrome } as const satisfies Record<string, ThemeDefinition>;
export type ThemeId = keyof typeof THEMES;
export const THEME_IDS = Object.keys(THEMES) as ThemeId[];

export type Appearance = { theme: ThemeId; mode: AppearanceMode };
export const DEFAULT_APPEARANCE: Appearance = { theme: "noise", mode: THEMES.noise.defaultMode };
export const THEME_COOKIE = "outfitnoise-theme";
/** Where the browser keeps the appearance for the offline page. The cookie is not readable for scripts. */
export const THEME_CACHE = "outfitnoise-theme";

export const isThemeId = (value: unknown): value is ThemeId => typeof value === "string" && Object.hasOwn(THEMES, value);
export const isAppearanceMode = (value: unknown): value is AppearanceMode => APPEARANCE_MODES.includes(value as AppearanceMode);
export const sameAppearance = (a: Appearance, b: Appearance) => a.theme === b.theme && a.mode === b.mode;

/** Only what the registry knows gets through. A theme that no longer exists becomes the original one, as a whole. */
export function toAppearance(theme: unknown, mode: unknown): Appearance | null {
  return isThemeId(theme) ? { theme, mode: isAppearanceMode(mode) ? mode : THEMES[theme].defaultMode } : null;
}
/** The form of the cookie, of the offline cache and of messages between tabs: "blush.light". */
export const writeAppearance = ({ theme, mode }: Appearance) => `${theme}.${mode}`;
export function readAppearance(text: unknown): Appearance | null {
  if (typeof text !== "string") return null;
  const [theme, mode, ...more] = text.split(".");
  return more.length ? null : toAppearance(theme, mode);
}
