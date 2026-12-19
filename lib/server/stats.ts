import { hexToLch, isNeutral } from "@/lib/domain/color";
import { daysBetween } from "@/lib/domain/score";
import type { WardrobeItem } from "@/lib/server/wardrobe";

const DORMANT_DAYS = 90;

export type ColorShare = { name: string; hex: string; items: WardrobeItem[] };
export type Stats = {
  mostWorn: WardrobeItem[];
  /** Owned for at least 90 days and not worn in that time. */
  dormant: WardrobeItem[];
  /** Too new to judge. */
  recent: WardrobeItem[];
  colors: ColorShare[];
  withoutColor: WardrobeItem[];
  costPerWear: { item: WardrobeItem; cents: number }[];
  pricedButUnworn: WardrobeItem[];
  withoutPrice: WardrobeItem[];
};

export function wardrobeStats(wardrobe: WardrobeItem[], today: string): Stats {
  const ownedDays = (g: WardrobeItem) => daysBetween(g.createdAt.slice(0, 10), today);
  const idle = wardrobe.filter((g) => g.lastWornOn === null || daysBetween(g.lastWornOn, today) >= DORMANT_DAYS);
  const colors = new Map<string, ColorShare>();
  for (const g of wardrobe) {
    if (!g.colorName || !g.colorHex) continue;
    const share = colors.get(g.colorName) ?? { name: g.colorName, hex: g.colorHex, items: [] };
    share.items.push(g);
    colors.set(g.colorName, share);
  }
  const priced = wardrobe.filter((g) => g.priceCents !== null);
  return {
    mostWorn: wardrobe.filter((g) => g.wearCount > 0).sort((a, b) => b.wearCount - a.wearCount),
    dormant: idle.filter((g) => ownedDays(g) >= DORMANT_DAYS).sort((a, b) => (a.lastWornOn ?? "").localeCompare(b.lastWornOn ?? "")),
    recent: idle.filter((g) => ownedDays(g) < DORMANT_DAYS),
    colors: [...colors.values()].sort((a, b) => b.items.length - a.items.length || Number(isNeutral(hexToLch(a.hex))) - Number(isNeutral(hexToLch(b.hex)))),
    withoutColor: wardrobe.filter((g) => !g.colorHex),
    costPerWear: priced.filter((g) => g.wearCount > 0).map((item) => ({ item, cents: Math.round(item.priceCents! / item.wearCount) })).sort((a, b) => a.cents - b.cents),
    pricedButUnworn: priced.filter((g) => g.wearCount === 0),
    withoutPrice: wardrobe.filter((g) => g.priceCents === null),
  };
}
