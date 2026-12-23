import type { ThemeDefinition } from "../types";

export const blush = {
  id: "blush",
  name: "BLUSH",
  defaultMode: "light",
  previewColors: { light: ["#fff7fa", "#ffffff", "#402832", "#ba376b"], dark: ["#1c1218", "#30202a", "#fff2f7", "#ff99bf"] },
  fonts: { display: "Playfair Display", heading: "Playfair Display", body: "DM Sans", navigation: "DM Sans", metadata: "DM Sans" },
} as const satisfies ThemeDefinition;
