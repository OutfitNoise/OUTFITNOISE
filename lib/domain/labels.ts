import { labelOr, type T } from "@/i18n/types";
import { ITEM_CATEGORIES, type ItemCategory } from "@/lib/domain/types";

export const categoryLabel = (t: T, category: ItemCategory): string => labelOr(t, `vocabulary.categories.${category}`, category);
export const CATEGORIES = ITEM_CATEGORIES;

/** Fabric colours to pick from when no analysis filled them in. */
export const COLORS: [id: string, hex: string][] = [
  ["black", "#1c1c1e"], ["anthracite", "#3b3d42"], ["grey", "#8a8c90"], ["light_grey", "#c9cacb"], ["white", "#f7f7f5"], ["off_white", "#eee8da"],
  ["beige", "#cfb995"], ["camel", "#b4864f"], ["brown", "#6b4a32"], ["navy", "#1f2c4c"], ["blue", "#3763a8"], ["light_blue", "#a9c4de"],
  ["petrol", "#1f5560"], ["dark_green", "#27432f"], ["olive", "#61653a"], ["green", "#3f8050"], ["burgundy", "#5f1f2b"], ["red", "#b5302c"],
  ["pink", "#e3b4bb"], ["purple", "#65457e"], ["orange", "#cf6f2c"], ["yellow", "#dcb53a"],
];
export const COLOR_IDS = COLORS.map(([id]) => id);
