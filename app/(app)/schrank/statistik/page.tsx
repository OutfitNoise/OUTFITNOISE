import Link from "next/link";
import type { ReactNode } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { PageHeader } from "@/components/page-header";
import { titled } from "@/i18n/localized";
import { getFormat, getT } from "@/i18n/server";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { wordFor } from "@/lib/domain/words";
import { getProfile, localDay } from "@/lib/server/profile";
import { wardrobeStats } from "@/lib/server/stats";
import { loadWardrobe, type WardrobeItem } from "@/lib/server/wardrobe";

export const generateMetadata = titled("statistics");
const FIRST = 6;

async function Row({ item, value }: { item: WardrobeItem; value: string }) {
  const t = await getT();
  return (
    <li>
      <Link href={`/schrank?teil=${item.id}`} className="flex min-h-16 items-center gap-4 border-b border-line py-2 hover:bg-hover active:bg-active">
        <span className="h-14 w-12 shrink-0 rounded-image bg-tile shadow-image p-1"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label: "" }} /></span>
        <span className="min-w-0 flex-1">{garmentLabel(t, item)}</span>
        <span className="shrink-0 meta text-secondary">{value}</span>
      </Link>
    </li>
  );
}
async function List({ title, note, entries, empty }: { title: string; note?: ReactNode; entries: { item: WardrobeItem; value: string }[]; empty: string }) {
  const t = await getT();
  return (
    <section className="mt-10">
      <h2>{title}</h2>
      {note && <p className="text-small text-muted">{note}</p>}
      {entries.length === 0 ? <p className="mt-2 text-muted">{empty}</p> : <ul className="mt-2">{entries.slice(0, FIRST).map((e) => <Row key={e.item.id} {...e} />)}</ul>}
      {entries.length > FIRST && <details><summary className="min-h-11 py-2.5 text-ink">{t("wardrobe.statistics.showAll", { count: entries.length })}</summary><ul>{entries.slice(FIRST).map((e) => <Row key={e.item.id} {...e} />)}</ul></details>}
    </section>
  );
}

export default async function Statistics() {
  const { id } = await requirePageUser();
  const [t, format] = await Promise.all([getT(), getFormat()]);
  const stats = await runAsUser(id, async (tx) => wardrobeStats(await loadWardrobe(tx), localDay((await getProfile(tx, id)).timezone)));
  const most = stats.colors[0]?.items.length ?? 1;
  return (
    <div className="page max-w-3xl">
      <PageHeader title={t("metadata.statistics")} back="/schrank" backLabel={t("navigation.closet")} />
      <List title={t("wardrobe.statistics.mostWorn")} empty={t("wardrobe.statistics.mostWornEmpty")} entries={stats.mostWorn.map((item) => ({ item, value: t("wardrobe.statistics.days", { count: item.wearCount }) }))} />
      <List title={t("wardrobe.statistics.dormant")} empty={t("wardrobe.statistics.dormantEmpty")} entries={stats.dormant.map((item) => ({ item, value: item.lastWornOn ? format.shortMonth(item.lastWornOn) : t("wardrobe.statistics.never") }))}
        note={stats.recent.length > 0 ? t("wardrobe.statistics.recent", { count: stats.recent.length }) : undefined} />
      <section className="mt-10">
        <h2>{t("wardrobe.statistics.colors")}</h2>
        <ul className="mt-2">
          {stats.colors.map((c) => (
            <li key={c.name}>
              <Link href={`/schrank?farbe=${encodeURIComponent(c.name)}`} className="grid min-h-11 grid-cols-[6.5rem_1fr_auto] items-center gap-3 active:opacity-60">
                <span className="truncate">{wordFor(t, "colors", c.name)}</span>
                <span aria-hidden className="h-5 rounded-[min(var(--radius-badge),0.375rem)] ring-1 ring-inset ring-control" style={{ width: `${(c.items.length / most) * 100}%`, background: c.hex }} />
                <span className="meta text-secondary">{c.items.length}</span>
              </Link>
            </li>
          ))}
        </ul>
        {stats.withoutColor.length > 0 && <p className="mt-2 text-small text-muted">{t("wardrobe.statistics.noColor", { count: stats.withoutColor.length })}</p>}
      </section>
      <List title={t("wardrobe.statistics.cost")} empty={t("wardrobe.statistics.costEmpty")} entries={stats.costPerWear.map(({ item, cents }) => ({ item, value: format.price(cents) }))}
        note={[stats.pricedButUnworn.length > 0 && t("wardrobe.statistics.unworn", { count: stats.pricedButUnworn.length }), stats.withoutPrice.length > 0 && t("wardrobe.statistics.noPrice", { count: stats.withoutPrice.length })].filter(Boolean).join(" ")} />
      {stats.pricedButUnworn.length > 0 && <List title={t("wardrobe.statistics.paidUnworn")} empty="" entries={stats.pricedButUnworn.map((item) => ({ item, value: format.price(item.priceCents!) }))} />}
    </div>
  );
}
