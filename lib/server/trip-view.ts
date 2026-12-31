import "server-only";
import { asc, eq } from "drizzle-orm";
import { tripItems } from "@/lib/db/schema";
import type { Tx } from "@/lib/db/user-transaction";
import { isOccasion, type OccasionId } from "@/lib/domain/day";
import { litresIn } from "@/lib/domain/pack";
import { blockOf } from "@/lib/domain/rules";
import { BAGS, hasForecast, phaseOf, type BagId, type TripPhase } from "@/lib/domain/trip";
import type { Trip } from "@/lib/server/day-context";
import { blockText, pieceView, type PieceView } from "@/lib/server/day-view";
import type { Week } from "@/lib/server/week";

export type Entry = typeof tripItems.$inferSelect;
export const entriesOf = (tx: Tx, tripId: string): Promise<Entry[]> => tx.select().from(tripItems).where(eq(tripItems.tripId, tripId)).orderBy(asc(tripItems.createdAt), asc(tripItems.id));

export type EntryView = {
  id: string; packed: boolean; count: number;
  /** A piece of the closet, or own words. */
  piece: PieceView | null; label: string;
  /** worn: it is part of the look on the way there, so it needs no room. */
  group: "worn" | "bag" | "own";
  /** It is in the laundry or lent out. */
  problem: string | null;
};
export type TripView = {
  id: string; /** Changes with every save. */ version: string; place: string; latitude: number; longitude: number; firstDay: string; lastDay: string; bag: BagId; washes: boolean; occasion: OccasionId; phase: TripPhase;
  entries: EntryView[];
  /** An estimate, without what is worn on the way. */
  litres: number; room: number;
  /** From this day on the weather is the one of last year. */
  lastYearFrom: string | null; hasWeather: boolean;
  /** The bag was packed before there was a forecast for every day. Now there is one. */
  isOutdated: boolean;
};

const ORDER = ["outer", "mid", "top", "dress", "bottom", "shoes", "accessory"];

export function tripView({ week, entries, today }: Week, trip: Trip): TripView {
  const [{ context, look: onTheWay }] = week;
  const { t, byId } = context;
  const worn = new Set((onTheWay ?? []).map((w) => w.itemId));
  const phase = phaseOf(trip, today);
  const views = entries.flatMap((entry): EntryView[] => {
    const common = { id: entry.id, packed: entry.packed, count: entry.count };
    if (!entry.itemId) return [{ ...common, piece: null, label: entry.label!, group: "own", problem: null }];
    const garment = byId.get(entry.itemId);
    if (!garment) return [];
    const piece = pieceView(t, garment);
    const block = blockOf(garment, { neverTerms: [], excludedToday: new Set() });
    return [{ ...common, piece, label: piece.label, group: worn.has(garment.id) ? "worn" : "bag", problem: phase !== "past" && block ? blockText(t, garment, block) : null }];
  });
  return {
    id: trip.id, version: trip.updatedAt.toISOString(), place: trip.place, latitude: trip.latitude, longitude: trip.longitude, firstDay: trip.firstDay, lastDay: trip.lastDay, bag: trip.bag, washes: trip.washes,
    occasion: isOccasion(trip.occasion) ? trip.occasion : "casual", phase,
    entries: views.sort((a, b) => (a.piece && b.piece ? ORDER.indexOf(a.piece.slot) - ORDER.indexOf(b.piece.slot) : 0)),
    litres: Math.round(litresIn(entries.flatMap((e) => e.itemId ?? []), onTheWay, byId)), room: BAGS[trip.bag],
    lastYearFrom: trip.weather?.lastYearFrom ?? null, hasWeather: !!trip.weather,
    isOutdated: phase === "ahead" && !trip.settled && hasForecast(trip.weather, trip),
  };
}
