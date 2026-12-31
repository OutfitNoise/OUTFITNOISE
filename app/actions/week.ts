"use server";
import { z } from "zod";
import { withUserTransaction, type Tx } from "@/lib/db/user-transaction";
import { isIsoDay, OCCASION_IDS, WEEK_DAYS, type IsoDay } from "@/lib/domain/day";
import type { Trip } from "@/lib/server/day-context";
import { onTrip } from "@/lib/server/trips";
import { clearDay, planOpenDays, saveUsualWeek, setPurpose, swapDays, type WeekAnswer } from "@/lib/server/week";

const day = z.custom<IsoDay>(isIsoDay);
const occasion = z.enum(OCCASION_IDS);
const purpose = z.object({ occasion, note: z.string().trim().max(200) });

/** Changes the week, or the days of a journey when the page shows one. Null: the journey was deleted in the meantime. */
async function change(tripId: string | null, work: (tx: Tx, userId: string, trip: Trip | null) => Promise<WeekAnswer>): Promise<WeekAnswer | null> {
  const id = z.uuid().nullable().parse(tripId);
  return withUserTransaction((tx, userId) => (id === null ? work(tx, userId, null) : onTrip(tx, userId, id, (trip) => work(tx, userId, trip))));
}

export async function planWeekAction(again: boolean): Promise<WeekAnswer> {
  const parsed = z.boolean().parse(again);
  return withUserTransaction((tx, userId) => planOpenDays(tx, userId, parsed));
}
export async function swapDaysAction(first: string, second: string, tripId: string | null = null): Promise<WeekAnswer | null> {
  const [a, b] = [day.parse(first), day.parse(second)];
  return change(tripId, (tx, userId, trip) => swapDays(tx, userId, a, b, trip));
}
export async function clearDayAction(which: string, tripId: string | null = null): Promise<WeekAnswer | null> {
  const parsed = day.parse(which);
  return change(tripId, (tx, userId, trip) => clearDay(tx, userId, parsed, trip));
}
export async function setPurposeAction(which: string, value: z.input<typeof purpose>, tripId: string | null = null): Promise<WeekAnswer | null> {
  const [parsed, chosen] = [day.parse(which), purpose.parse(value)];
  return change(tripId, (tx, userId, trip) => setPurpose(tx, userId, parsed, chosen, trip));
}
/** Seven occasions, Monday first, or none to have no usual week any more. */
export async function saveUsualWeekAction(occasions: string[]): Promise<WeekAnswer> {
  const parsed = z.union([z.array(occasion).length(WEEK_DAYS), z.array(occasion).length(0)]).parse(occasions);
  return withUserTransaction((tx, userId) => saveUsualWeek(tx, userId, parsed));
}
