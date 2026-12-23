import type { ThemeDefinition } from "../types";

export const pure = {
  id: "pure",
  name: "PURE",
  defaultMode: "system",
  previewColors: { light: ["#f7f8fa", "#ffffff", "#171717", "#282828"], dark: ["#111214", "#1d2024", "#f5f6f8", "#f1f3f5"] },
  fonts: { display: "Manrope", heading: "Manrope", body: "Inter", navigation: "Inter", metadata: "Inter" },
} as const satisfies ThemeDefinition;
