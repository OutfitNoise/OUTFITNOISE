import type { ThemeDefinition } from "../types";

export const noise = {
  id: "noise",
  name: "NOISE",
  defaultMode: "dark",
  previewColors: { light: ["#f2f0eb", "#ffffff", "#0b0b0b", "#c9231a"], dark: ["#0b0b0b", "#141414", "#f2f0eb", "#ff3b30"] },
  fonts: { display: "Anton", heading: "Barlow Condensed", body: "Inter", navigation: "Barlow Condensed", metadata: "JetBrains Mono" },
} as const satisfies ThemeDefinition;
