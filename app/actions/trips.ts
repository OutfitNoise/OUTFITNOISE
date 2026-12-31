"use server";
import { z } from "zod";
import { getT } from "@/i18n/server";
import { requireUserId } from "@/lib/auth/session";
import { throttle } from "@/lib/auth/throttle";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { isIsoDay, OCCASION_IDS, type IsoDay } from "@/lib/domain/day";
import { BAG_IDS } from "@/lib/domain/trip";
import type { PieceView } from "@/lib/server/day-view";
import {
  addOwnEntry, addPieces, changeEntry, closetFor, createTrip, deleteTrip, keepBag, onTrip, planTrip, removeEntry, updateTrip, type Saved, type TripInput,
} from "@/lib/server/trips";
import { answer, type WeekAnswer } from "@/lib/server/week";

const id = z.uuid();
const day = z.custom<IsoDay>(isIsoDay);
const tripSchema = z.object({
  place: z.object({ name: z.string().trim().min(1).max(120), latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180) }),
  firstDay: day, lastDay: day, bag: z.enum(BAG_IDS as [TripInput["bag"], ...TripInput["bag"][]]), washes: z.boolean(), occasion: z.enum(OCCASION_IDS),
});

/** Packing takes computing time and a save asks the weather service too, so nobody does it a hundred times a minute. */
const mayPack = (userId: string) => throttle(`trip:${userId}`, 30, 300);
const tooOften = async () => (await getT())("errors.tooManyAttemptsLong");
async function save(work: (userId: string) => Promise<Saved>): Promise<Saved> {
  const userId = await requireUserId();
  if (!(await mayPack(userId))) return { ok: false, text: await tooOften() };
  return work(userId);
}
export async function createTripAction(input: TripInput): Promise<Saved> {
  const parsed = tripSchema.parse(input);
  return save((userId) => createTrip(userId, parsed));
}
export async function updateTripAction(trip: string, input: TripInput): Promise<Saved> {
  const [tripId, parsed] = [id.parse(trip), tripSchema.parse(input)];
  return save((userId) => updateTrip(userId, tripId, parsed));
}
export async function deleteTripAction(trip: string): Promise<void> {
  const tripId = id.parse(trip);
  await withUserTransaction((tx, userId) => deleteTrip(tx, userId, tripId));
}

/** Null: the journey was deleted in the meantime. */
export async function planTripAction(trip: string, again: boolean): Promise<WeekAnswer | null> {
  const [tripId, other] = [id.parse(trip), z.boolean().parse(again)];
  const refused = (await mayPack(await requireUserId())) ? null : await tooOften();
  return withUserTransaction((tx, userId) => onTrip(tx, userId, tripId, (found) => (refused ? answer(tx, userId, found, false, refused) : planTrip(tx, userId, found, other))));
}
export async function keepBagAction(trip: string): Promise<WeekAnswer | null> {
  const tripId = id.parse(trip);
  return withUserTransaction((tx, userId) => onTrip(tx, userId, tripId, (found) => keepBag(tx, userId, found)));
}

const changeSchema = z.object({ packed: z.boolean().optional(), count: z.number().int().min(1).max(99).optional() });
export async function changeEntryAction(trip: string, entry: string, change: z.input<typeof changeSchema>): Promise<void> {
  const [tripId, entryId, parsed] = [id.parse(trip), id.parse(entry), changeSchema.parse(change)];
  await withUserTransaction((tx) => changeEntry(tx, tripId, entryId, parsed));
}
const ownSchema = z.object({ label: z.string().trim().min(1).max(80), count: z.number().int().min(1).max(99) });
export async function addOwnEntryAction(trip: string, entry: z.input<typeof ownSchema>): Promise<WeekAnswer | null> {
  const [tripId, parsed] = [id.parse(trip), ownSchema.parse(entry)];
  return withUserTransaction((tx, userId) => onTrip(tx, userId, tripId, (found) => addOwnEntry(tx, userId, found, parsed)));
}
export async function addPiecesAction(trip: string, itemIds: string[]): Promise<WeekAnswer | null> {
  const [tripId, ids] = [id.parse(trip), z.array(id).min(1).max(100).parse(itemIds)];
  return withUserTransaction((tx, userId) => onTrip(tx, userId, tripId, (found) => addPieces(tx, userId, found, ids)));
}
export async function removeEntryAction(trip: string, entry: string): Promise<WeekAnswer | null> {
  const [tripId, entryId] = [id.parse(trip), id.parse(entry)];
  return withUserTransaction((tx, userId) => onTrip(tx, userId, tripId, (found) => removeEntry(tx, userId, found, entryId)));
}
/** The pieces of the closet that are not on the list yet. */
export async function closetForTripAction(trip: string): Promise<PieceView[]> {
  const tripId = id.parse(trip);
  return withUserTransaction((tx, userId) => closetFor(tx, userId, tripId));
}
