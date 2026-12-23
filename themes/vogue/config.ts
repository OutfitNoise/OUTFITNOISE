import type { ThemeDefinition } from "../types";

export const vogue = {
  id: "vogue",
  name: "VOGUE",
  defaultMode: "light",
  previewColors: { light: ["#f8f6f2", "#ffffff", "#191816", "#715832"], dark: ["#141310", "#24211c", "#f8f4eb", "#d4b886"] },
  fonts: { display: "Cormorant Garamond", heading: "Cormorant Garamond", body: "Manrope", navigation: "Manrope", metadata: "Manrope" },
} as const satisfies ThemeDefinition;
