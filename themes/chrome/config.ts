import type { ThemeDefinition } from "../types";

export const chrome = {
  id: "chrome",
  name: "CHROME",
  defaultMode: "dark",
  previewColors: { light: ["#f3f2fc", "#ffffff", "#18172b", "#6343bd"], dark: ["#101019", "#1b1b2b", "#f1f1ff", "#b6a0ff"] },
  fonts: { display: "Space Grotesk", heading: "Space Grotesk", body: "Sora", navigation: "Sora", metadata: "JetBrains Mono" },
} as const satisfies ThemeDefinition;
