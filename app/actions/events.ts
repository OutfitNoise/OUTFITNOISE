"use server";
import { z } from "zod";
import { requireUserId } from "@/lib/auth/session";
import { withUserTransaction } from "@/lib/db/user-transaction";
import { isIsoDay, OCCASION_IDS, type IsoDay } from "@/lib/domain/day";
import { MAX_EVENT_NAME } from "@/lib/domain/events";
import { deleteEvent, reserveLook, saveEvent, type EventInput, type SavedEvent } from "@/lib/server/events";

const day = z.custom<IsoDay>(isIsoDay);
const ids = z.array(z.uuid()).min(1).max(12);
const occasion = z.enum(OCCASION_IDS);
const eventSchema = z.object({
  event: z.string().trim().min(1).max(MAX_EVENT_NAME), day, occasion, eveningOccasion: occasion.nullable(), note: z.string().trim().max(200),
});

/** `itemIds`: the look the person came with. */
export async function createEventAction(input: EventInput, itemIds: string[] | null = null): Promise<SavedEvent> {
  const [parsed, look] = [eventSchema.parse(input), ids.nullable().parse(itemIds)];
  return saveEvent(await requireUserId(), parsed, { itemIds: look ?? undefined });
}
/** `from`: the day the event was on so far. */
export async function updateEventAction(from: string, input: EventInput): Promise<SavedEvent> {
  const [before, parsed] = [day.parse(from), eventSchema.parse(input)];
  return saveEvent(await requireUserId(), parsed, { from: before });
}
export async function reserveLookAction(which: string, itemIds: string[]): Promise<SavedEvent> {
  const [parsed, look] = [day.parse(which), ids.parse(itemIds)];
  return reserveLook(await requireUserId(), parsed, look);
}
export async function deleteEventAction(which: string): Promise<void> {
  const parsed = day.parse(which);
  await withUserTransaction((tx, userId) => deleteEvent(tx, userId, parsed));
}
