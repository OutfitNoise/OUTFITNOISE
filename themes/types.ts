export const APPEARANCE_MODES = ["light", "dark", "system"] as const;
export type AppearanceMode = (typeof APPEARANCE_MODES)[number];

/** Everything a component may ask about a theme. How a theme looks stands in its theme.css. */
export interface ThemeDefinition {
  /** Never shown and never changed: it is stored with the account. */
  id: string;
  /** The same in every language. The description is `themes.<id>.description`. */
  name: string;
  defaultMode: AppearanceMode;
  /** Background, surface, text, accent. The same values as in theme.css; ci/check-themes.mts compares them. */
  previewColors: { light: readonly [string, string, string, string]; dark: readonly [string, string, string, string] };
  /** Families of themes/fonts.ts. */
  fonts: { display: string; heading: string; body: string; navigation: string; metadata: string };
}
