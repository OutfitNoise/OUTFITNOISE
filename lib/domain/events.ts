import { daysBetween } from "@/lib/domain/day";
import type { Availability } from "@/lib/domain/types";

/** An event is a day with a name. More than this many cannot lie ahead of a person. */
export const MAX_EVENTS = 50;
export const MAX_EVENT_NAME = 60;
export type Place = Exclude<Availability, "available">;

/** From this many days before an event on, the app reminds of a piece that is not there. Getting something back from a friend takes longer than washing it. */
const REMIND_FROM: Record<Place, number> = { laundry: 5, lent: 14 };
export const FIRST_REMINDER = Math.max(...Object.values(REMIND_FROM));
export const isDue = (place: Place, ahead: number): boolean => ahead <= REMIND_FROM[place];

/** With at least so many days left, a piece in the laundry or with a friend can still be part of the look. */
const TIME_TO_RETURN = 2;
export const canReturn = (today: string, day: string): boolean => daysBetween(today, day) >= TIME_TO_RETURN;

/** In the days before an event the app says which pieces its look needs. */
export const RESERVED_DAYS = 7;
export type Reserved = { event: string; day: string; itemIds: string[] };
/** The next event after this day whose look needs one of these pieces, and which of them. */
export function reservedFrom(events: readonly Reserved[], day: string, itemIds: readonly string[]): Reserved | null {
  const near = events.filter((e) => e.day > day && daysBetween(day, e.day) <= RESERVED_DAYS).sort((a, b) => a.day.localeCompare(b.day));
  for (const e of near) {
    const needed = itemIds.filter((id) => e.itemIds.includes(id));
    if (needed.length > 0) return { ...e, itemIds: needed };
  }
  return null;
}
