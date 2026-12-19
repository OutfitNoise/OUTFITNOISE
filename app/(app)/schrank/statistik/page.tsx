import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { GarmentPicture } from "@/components/garment-picture";
import { PageHeader } from "@/components/page-header";
import { requirePageUser } from "@/lib/auth/session";
import { runAsUser } from "@/lib/db/user-transaction";
import { garmentLabel } from "@/lib/domain/explain";
import { getProfile, localDay } from "@/lib/server/profile";
import { wardrobeStats } from "@/lib/server/stats";
import { loadWardrobe, type WardrobeItem } from "@/lib/server/wardrobe";

export const metadata: Metadata = { title: "Was trage ich wirklich?" };
const euro = (cents: number) => (cents / 100).toLocaleString("de-DE", { style: "currency", currency: "EUR" });
const FIRST = 6;

function Row({ item, value }: { item: WardrobeItem; value: string }) {
  return (
    <li>
      <Link href={`/schrank?teil=${item.id}`} className="flex min-h-16 items-center gap-4 py-1 active:opacity-60">
        <span className="h-14 w-12 shrink-0 rounded-lg bg-surface p-1"><GarmentPicture piece={{ mediaId: item.mediaId, cutout: item.hasCutout, aspect: item.aspect, crop: item.crop, colorHex: item.colorHex, label: "" }} /></span>
        <span className="min-w-0 flex-1">{garmentLabel(item)}</span>
        <span className="shrink-0 text-small text-muted">{value}</span>
      </Link>
    </li>
  );
}
function List({ title, note, entries, empty }: { title: string; note?: ReactNode; entries: { item: WardrobeItem; value: string }[]; empty: string }) {
  return (
    <section className="mt-10">
      <h2>{title}</h2>
      {note && <p className="text-small text-muted">{note}</p>}
      {entries.length === 0 ? <p className="mt-2 text-muted">{empty}</p> : <ul className="mt-2">{entries.slice(0, FIRST).map((e) => <Row key={e.item.id} {...e} />)}</ul>}
      {entries.length > FIRST && <details><summary className="min-h-11 py-2.5 text-accent">Alle {entries.length} zeigen</summary><ul>{entries.slice(FIRST).map((e) => <Row key={e.item.id} {...e} />)}</ul></details>}
    </section>
  );
}

export default async function Statistics() {
  const { id } = await requirePageUser();
  const stats = await runAsUser(id, async (tx) => wardrobeStats(await loadWardrobe(tx), localDay((await getProfile(tx, id)).timezone)));
  const most = stats.colors[0]?.items.length ?? 1;
  return (
    <div className="mx-auto max-w-2xl px-5 pb-28 pt-[max(0.5rem,env(safe-area-inset-top))] lg:pt-8">
      <PageHeader title="Was trage ich wirklich?" back="/schrank" backLabel="Schrank" />
      <List title="Am meisten getragen" empty="Noch kein Eintrag. Tippe morgens auf „Heute getragen“." entries={stats.mostWorn.map((item) => ({ item, value: item.wearCount === 1 ? "1 Tag" : `${item.wearCount} Tage` }))} />
      <List title="Seit 90 Tagen nicht getragen" empty="Nichts liegt so lange." entries={stats.dormant.map((item) => ({ item, value: item.lastWornOn ? new Date(`${item.lastWornOn}T12:00`).toLocaleDateString("de-DE", { month: "short", year: "numeric" }) : "nie" }))}
        note={stats.recent.length > 0 ? `${stats.recent.length} ungetragene Teile sind erst seit Kurzem im Schrank und zählen hier nicht mit.` : undefined} />
      <section className="mt-10">
        <h2>Farben</h2>
        <ul className="mt-2">
          {stats.colors.map((c) => (
            <li key={c.name}>
              <Link href={`/schrank?farbe=${encodeURIComponent(c.name)}`} className="grid min-h-11 grid-cols-[6.5rem_1fr_auto] items-center gap-3 active:opacity-60">
                <span className="truncate">{c.name}</span>
                <span aria-hidden className="h-5 rounded-sm ring-1 ring-inset ring-control" style={{ width: `${(c.items.length / most) * 100}%`, background: c.hex }} />
                <span className="text-small text-muted">{c.items.length}</span>
              </Link>
            </li>
          ))}
        </ul>
        {stats.withoutColor.length > 0 && <p className="mt-2 text-small text-muted">Bei {stats.withoutColor.length} Teilen fehlt die Farbe.</p>}
      </section>
      <List title="Kosten pro Tragen" empty="Trag bei einem getragenen Teil den Kaufpreis ein." entries={stats.costPerWear.map(({ item, cents }) => ({ item, value: euro(cents) }))}
        note={[stats.pricedButUnworn.length > 0 && `${stats.pricedButUnworn.length} Teile mit Preis sind noch nie getragen.`, stats.withoutPrice.length > 0 && `Bei ${stats.withoutPrice.length} Teilen fehlt der Kaufpreis.`].filter(Boolean).join(" ")} />
      {stats.pricedButUnworn.length > 0 && <List title="Bezahlt, aber nie getragen" empty="" entries={stats.pricedButUnworn.map((item) => ({ item, value: euro(item.priceCents!) }))} />}
    </div>
  );
}
