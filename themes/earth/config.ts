import type { ThemeDefinition } from "../types";

export const earth = {
  id: "earth",
  name: "EARTH",
  defaultMode: "light",
  previewColors: { light: ["#f5f1e8", "#fffcf5", "#34382d", "#506348"], dark: ["#171b15", "#282e22", "#f3eedf", "#a6bb91"] },
  fonts: { display: "Fraunces", heading: "Fraunces", body: "Nunito Sans", navigation: "Nunito Sans", metadata: "Nunito Sans" },
} as const satisfies ThemeDefinition;
