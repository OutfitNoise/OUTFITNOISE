"use server";
import { z } from "zod";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { isIsoDay, OCCASION_IDS, WEEK_DAYS, type IsoDay } from "@/lib/domain/day";
import { clearDay, planOpenDays, saveUsualWeek, setPurpose, swapDays, type WeekAnswer } from "@/lib/server/week";

const day = z.custom<IsoDay>(isIsoDay);
const occasion = z.enum(OCCASION_IDS);
const purpose = z.object({ occasion, note: z.string().trim().max(200) });

export async function planWeekAction(again: boolean): Promise<WeekAnswer> {
  const parsed = z.boolean().parse(again);
  return withUserTransaction((tx, userId) => planOpenDays(tx, userId, parsed));
}
export async function swapDaysAction(first: string, second: string): Promise<WeekAnswer> {
  const [a, b] = [day.parse(first), day.parse(second)];
  return withUserTransaction((tx, userId) => swapDays(tx, userId, a, b));
}
export async function clearDayAction(which: string): Promise<WeekAnswer> {
  const parsed = day.parse(which);
  return withUserTransaction((tx, userId) => clearDay(tx, userId, parsed));
}
export async function setPurposeAction(which: string, value: z.input<typeof purpose>): Promise<WeekAnswer> {
  const [parsed, chosen] = [day.parse(which), purpose.parse(value)];
  return withUserTransaction((tx, userId) => setPurpose(tx, userId, parsed, chosen));
}
/** Seven occasions, Monday first, or none to have no usual week any more. */
export async function saveUsualWeekAction(occasions: string[]): Promise<WeekAnswer> {
  const parsed = z.union([z.array(occasion).length(WEEK_DAYS), z.array(occasion).length(0)]).parse(occasions);
  return withUserTransaction((tx, userId) => saveUsualWeek(tx, userId, parsed));
}
