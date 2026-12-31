"use client";
import { Plus, X } from "lucide-react";
import { useDeferredValue, useEffect, useState, type FormEvent } from "react";
import { addOwnEntryAction, addPiecesAction, changeEntryAction, closetForTripAction, removeEntryAction } from "@/app/actions/trips";
import { GarmentPicture } from "@/components/garment-picture";
import { Button, IconButton, Input, Message, Sheet, Toggle } from "@/components/ui";
import type { Plan } from "@/components/week/use-plan";
import { useFormat, useT } from "@/i18n/client";
import { slotLabel } from "@/lib/domain/explain";
import type { PieceView } from "@/lib/server/day-view";
import type { EntryView, TripView } from "@/lib/server/trip-view";

const GROUPS = ["worn", "bag", "own"] as const;

export function PackingList({ plan, trip }: { plan: Plan; trip: TripView }) {
  const t = useT();
  const format = useFormat();
  const { entries } = trip;
  const [label, setLabel] = useState("");
  const [picking, setPicking] = useState(false);
  const clothes = entries.some((e) => e.piece);

  /** The tick answers at once. Only when the server did not hear of it, it goes back. */
  async function save(entry: EntryView, change: Partial<Pick<EntryView, "packed" | "count">>) {
    const put = (values: Partial<EntryView>) => plan.setView((v) => ({ ...v, trip: v.trip && { ...v.trip, entries: v.trip.entries.map((e) => (e.id === entry.id ? { ...e, ...values } : e)) } }));
    put(change);
    const ok = await changeEntryAction(trip.id, entry.id, change).then(() => true, () => false);
    if (ok) return;
    put({ packed: entry.packed, count: entry.count });
    plan.setNotice({ text: t("today.offline.unchanged"), error: true });
  }
  async function addOwn(event: FormEvent) {
    event.preventDefault();
    const words = label.trim();
    if (words && await plan.change("own", () => addOwnEntryAction(trip.id, { label: words, count: 1 }))) setLabel("");
  }

  return (
    <>
      <p className="text-secondary">{t("trips.ticked", { done: entries.filter((e) => e.packed).length, total: entries.length })}</p>
      {clothes && <p className="text-small text-muted">{t("trips.list.room", { litres: format.number(trip.litres), room: format.number(trip.room) })}</p>}
      {trip.litres > trip.room && <Message tone="warn">{t("trips.list.tooFull")}</Message>}
      {!clothes && <p className="mt-2 max-w-prose text-small text-secondary">{t("trips.list.empty")}</p>}
      {GROUPS.map((group) => {
        const own = entries.filter((e) => e.group === group);
        return own.length > 0 && (
          <section key={group} aria-label={t(`trips.list.${group}`)} className="mt-6">
            <h3 className="text-sub">{t(`trips.list.${group}`)}</h3>
            <ul className="mt-1 border-t border-line">
              {own.map((entry) => <Row key={entry.id} entry={entry} busy={plan.busy !== null} onSave={(change) => void save(entry, change)} onRemove={() => void plan.change(entry.id, () => removeEntryAction(trip.id, entry.id))} />)}
            </ul>
          </section>
        );
      })}
      <form className="mt-4 flex flex-wrap gap-3" onSubmit={(e) => void addOwn(e)}>
        <div className="min-w-0 flex-1 basis-48"><Input aria-label={t("trips.list.addOwn")} value={label} maxLength={80} enterKeyHint="done" placeholder={t("trips.list.ownExample")} onChange={(e) => setLabel(e.target.value)} /></div>
        <Button type="submit" className="hyphens-auto wrap-anywhere" busy={plan.busy === "own"} disabled={plan.busy !== null || !label.trim()}>{t("trips.list.add")}</Button>
      </form>
      <Button className="mt-3 hyphens-auto wrap-anywhere" disabled={plan.busy !== null} onClick={() => setPicking(true)}><Plus aria-hidden className="size-5" />{t("trips.list.addPiece")}</Button>
      {picking && <PiecesSheet trip={trip.id} onClose={() => setPicking(false)} onPick={(ids) => { setPicking(false); void plan.change("pieces", () => addPiecesAction(trip.id, ids)); }} />}
    </>
  );
}

function Row({ entry, busy, onSave, onRemove }: { entry: EntryView; busy: boolean; onSave: (change: Partial<Pick<EntryView, "packed" | "count">>) => void; onRemove: () => void }) {
  const t = useT();
  const { piece, label } = entry;
  /** What is typed. Only a whole number is saved, an empty field goes back to the last one. */
  const [count, setCount] = useState(String(entry.count));
  const keep = () => {
    const value = Math.round(Number(count));
    if (value >= 1 && value <= 99) { if (value !== entry.count) onSave({ count: value }); setCount(String(value)); } else setCount(String(entry.count));
  };
  return (
    <li className="flex flex-wrap items-center gap-x-3 border-b border-line py-1">
      {piece && <span className="size-14 shrink-0 rounded-image bg-tile p-1 shadow-image"><GarmentPicture piece={piece} /></span>}
      <div className="min-w-0 flex-1 basis-32"><Toggle label={label} hint={entry.problem ?? undefined} checked={entry.packed} onChange={(packed) => onSave({ packed })} /></div>
      <span className="ml-auto flex items-center">
        {!piece && <Input type="number" inputMode="numeric" min={1} max={99} aria-label={t("trips.list.count", { name: label })} className="min-h-11 w-[4.5rem] text-right" value={count} onChange={(e) => setCount(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />}
        <IconButton label={t("trips.list.remove", { name: label })} disabled={busy} onClick={onRemove}><X aria-hidden className="size-5 text-muted" /></IconButton>
      </span>
    </li>
  );
}

/** The closet without what is on the list. It is only fetched when somebody wants to add something. */
function PiecesSheet({ trip, onClose, onPick }: { trip: string; onClose: () => void; onPick: (ids: string[]) => void }) {
  const t = useT();
  const [closet, setCloset] = useState<PieceView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  useEffect(() => { closetForTripAction(trip).then(setCloset, () => setFailed(true)); }, [trip]);
  const words = useDeferredValue(query).toLocaleLowerCase(t.locale).split(/\s+/).filter(Boolean);
  const found = (closet ?? []).filter((p) => { const text = [p.label, p.brand, p.detail, slotLabel(t, p.slot)].join(" ").toLocaleLowerCase(t.locale); return words.every((word) => text.includes(word)); });
  return (
    <Sheet open onOpenChange={onClose} title={t("trips.pick.title")}
      footer={<Button look="primary" size="tall" className="w-full" disabled={chosen.length === 0} onClick={() => onPick(chosen)}>{t("trips.pick.submit", { count: chosen.length })}</Button>}>
      <Input type="search" aria-label={t("trips.pick.search")} placeholder={t("trips.pick.search")} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div aria-live="polite">
        {failed && <Message tone="error" className="mt-3">{t("common.offline.server")}</Message>}
        {closet && found.length === 0 && <p className="mt-3 text-small text-muted">{t("trips.pick.empty")}</p>}
      </div>
      {!closet && !failed && <div aria-hidden className="mt-3 h-40 rounded-image bg-tile opacity-60 motion-safe:animate-pulse" />}
      <ul className="mt-2 divide-y divide-line">
        {found.map((p) => (
          <li key={p.id} className="flex items-center gap-4 py-1">
            <span className="size-14 shrink-0 rounded-image bg-tile p-1 shadow-image"><GarmentPicture piece={p} /></span>
            <div className="min-w-0 flex-1"><Toggle label={p.label} hint={slotLabel(t, p.slot)} checked={chosen.includes(p.id)} onChange={(on) => setChosen(on ? [...chosen, p.id] : chosen.filter((id) => id !== p.id))} /></div>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
