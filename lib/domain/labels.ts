import type { ItemCategory } from "@/lib/domain/types";

export const CATEGORY_LABEL: Record<ItemCategory, string> = {
  top: "Oberteil", pants: "Hose", skirt: "Rock", dress: "Kleid", outerwear: "Jacke", shoes: "Schuhe", accessory: "Accessoire",
};
export const CATEGORIES = Object.entries(CATEGORY_LABEL).map(([value, label]) => ({ value: value as ItemCategory, label }));

/** Fabric colours to pick from when no analysis filled them in. */
export const COLORS: [name: string, hex: string][] = [
  ["schwarz", "#1c1c1e"], ["anthrazit", "#3b3d42"], ["grau", "#8a8c90"], ["hellgrau", "#c9cacb"], ["weiß", "#f7f7f5"], ["offwhite", "#eee8da"],
  ["beige", "#cfb995"], ["camel", "#b4864f"], ["braun", "#6b4a32"], ["dunkelblau", "#1f2c4c"], ["blau", "#3763a8"], ["hellblau", "#a9c4de"],
  ["petrol", "#1f5560"], ["dunkelgrün", "#27432f"], ["olivgrün", "#61653a"], ["grün", "#3f8050"], ["bordeaux", "#5f1f2b"], ["rot", "#b5302c"],
  ["rosa", "#e3b4bb"], ["violett", "#65457e"], ["orange", "#cf6f2c"], ["gelb", "#dcb53a"],
];
