import { and, eq, isNotNull } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dailyExclusions, dayPlans, profiles, tripItems, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { addDays, type IsoDay } from "@/lib/domain/day";
import { MAX_EVENTS } from "@/lib/domain/events";
import { env } from "@/lib/env";
import { changePlan, releaseItem, swapPiece, undoSwap, wearLook } from "@/lib/server/day-commands";
import { DayOutside, loadDayContext } from "@/lib/server/day-context";
import { loadDayPage } from "@/lib/server/day-page";
import { buildDayView } from "@/lib/server/day-view";
import { deleteEvent, loadEvents, loadReminders, reservedPieces, reserveLook, saveEvent, type EventInput } from "@/lib/server/events";
import { deleteItem, setAvailability } from "@/lib/server/items";
import { localDay } from "@/lib/server/profile";
import { createTrip, deleteTrip, loadTripPage } from "@/lib/server/trips";
import { clearDay, loadWeekPage, planOpenDays } from "@/lib/server/week";
import { startMockWeather } from "../support/mock-weather";
import { createTestItem, createTestUser } from "../support/users";

let user: string, tops: string[], pants: string[], shoes: string[], suit: string[];
let weather: Awaited<ReturnType<typeof startMockWeather>>;
const as = <T>(work: (tx: Tx) => Promise<T>, who = user) => runAsUser(who, work);
const TODAY = localDay("Europe/Berlin");
const day = (ahead: number) => addDays(TODAY, ahead) as IsoDay;
const wedding = (ahead: number, more: Partial<EventInput> = {}): EventInput => ({ event: "Wedding", day: day(ahead), occasion: "celebration", eveningOccasion: null, note: "", ...more });
/** What the person reads when it did not work. */
const told = async (work: ReturnType<typeof saveEvent>) => { const saved = await work; return saved.ok ? "saved" : saved.text; };
const view = (ahead: number) => as(async (tx) => buildDayView(tx, await loadDayContext(tx, user, day(ahead))));
const idsOf = (pieces: { id: string }[]) => pieces.map((p) => p.id).sort();
const upcoming = async () => (await as((tx) => loadEvents(tx, user))).upcoming;
const row = async (ahead: number) => (await as((tx) => tx.select().from(dayPlans).where(eq(dayPlans.day, day(ahead)))))[0];
const place = (id: string, availability: "available" | "laundry" | "lent") => as((tx) => setAvailability(tx, id, availability));

beforeAll(async () => { weather = await startMockWeather(0); env().weatherUrl = env().weatherArchiveUrl = `http://127.0.0.1:${weather.port}`; });
afterAll(() => weather.close());
beforeEach(async () => {
  Object.assign(weather.state, { down: false, calls: 0, asked: [] });
  user = await createTestUser();
  const add = (n: number, values: Parameters<typeof createTestItem>[1]) => Promise.all(Array.from({ length: n }, () => createTestItem(user, { warmth: 2, ...values })));
  tops = await add(8, { category: "top", layer: "base" });
  pants = await add(3, { category: "pants", layer: null });
  shoes = await add(2, { category: "shoes", layer: null });
  suit = [tops[0], pants[0], shoes[0]];
});

describe("an event", () => {
  it("opens a day far ahead, without asking for a weather nobody knows, and closes it again", async () => {
    await as((tx) => tx.update(profiles).set({ latitude: 52.52, longitude: 13.41 }).where(eq(profiles.userId, user)));
    await expect(view(45)).rejects.toThrow(DayOutside);
    expect(await saveEvent(user, wedding(45, { note: "outdoors" }))).toEqual({ ok: true, day: day(45) });
    const opened = await loadDayPage(user, day(45));
    expect(opened).toMatchObject({ event: "Wedding", occasion: "celebration", note: "outdoors", weatherLine: null, ask: false });
    expect(opened.looks.length).toBeGreaterThan(0);
    expect(weather.state.asked).toEqual([]);
    expect(await upcoming()).toEqual([expect.objectContaining({ event: "Wedding", day: day(45), ahead: 45, pieces: [], missing: [] })]);
    await as((tx) => deleteEvent(tx, user, day(45)));
    expect([await upcoming(), await row(45)]).toEqual([[], undefined]);
    await expect(view(45)).rejects.toThrow(DayOutside);
  });

  it("gets the forecast as soon as one reaches its day, and manual weather before that", async () => {
    await as((tx) => tx.update(profiles).set({ latitude: 52.52, longitude: 13.41 }).where(eq(profiles.userId, user)));
    await saveEvent(user, wedding(12));
    expect((await loadDayPage(user, day(12))).weatherLine).toBeTruthy();
    expect(weather.state.asked).toEqual([expect.objectContaining({ path: "/v1/forecast", forecast_days: "16" })]);
    await saveEvent(user, wedding(60, { event: "Gala" }));
    await as((tx) => changePlan(tx, user, day(60), { manualWeather: { morning: 4, midday: 8, evening: 5, rain: false, wind: false } }));
    expect((await loadDayPage(user, day(60)))).toMatchObject({ weatherSource: { kind: "manual" }, hours: [{ temperature: 4 }, { temperature: 8 }, { temperature: 5 }] });
  });

  it("refuses what makes no sense, with a sentence about it", async () => {
    await saveEvent(user, wedding(20));
    expect(await told(saveEvent(user, wedding(-1)))).toBe("This day is already over.");
    expect(await told(saveEvent(user, wedding(331)))).toMatch(/too far|that far ahead/);
    expect(await told(saveEvent(user, wedding(20, { event: "Gala" })))).toMatch(/^“Wedding” is already on .+\. Choose another day/);
    expect(await told(saveEvent(user, wedding(21), { from: day(22) }))).toMatch(/does not exist any more/);
    expect(await told(reserveLook(user, day(22), suit))).toMatch(/does not exist any more/);
    expect(await upcoming()).toHaveLength(1);
  });

  it("of which nobody has more than fifty ahead", async () => {
    await as((tx) => tx.insert(dayPlans).values(Array.from({ length: MAX_EVENTS }, (_, i) => ({ userId: user, day: day(i + 30), event: `Party ${i}` }))));
    expect(await told(saveEvent(user, wedding(20)))).toMatch(/very many events/);
    expect(await told(saveEvent(user, wedding(200, { event: "Moved" }), { from: day(30) }))).toBe("saved");
  });

  it("belongs to one person", async () => {
    await saveEvent(user, wedding(20), { itemIds: suit });
    const other = await createTestUser();
    expect(await as((tx) => loadEvents(tx, other), other)).toMatchObject({ upcoming: [], past: [] });
    expect(await told(saveEvent(other, wedding(20), { from: day(20) }))).toMatch(/does not exist any more/);
    expect(await told(saveEvent(other, wedding(20), { itemIds: suit }))).not.toBe("saved");
    await as((tx) => deleteEvent(tx, other, day(20)), other);
    expect((await upcoming())[0].pieces).toHaveLength(3);
  });

  it("keeps what was already written down for its day", async () => {
    await as((tx) => changePlan(tx, user, day(3), { note: "new shoes", eveningOccasion: "dinner" }));
    await as((tx) => planOpenDays(tx, user, false));
    expect((await row(3)).plannedLook).not.toBeNull();
    await saveEvent(user, wedding(3));
    // The look was planned for another question.
    expect(await row(3)).toMatchObject({ event: "Wedding", occasion: "celebration", note: "new shoes", eveningOccasion: "dinner", plannedLook: null });
  });
});

describe("the look for an event", () => {
  it("is reserved with the event or later, and stays when the event changes", async () => {
    await saveEvent(user, wedding(40), { itemIds: suit });
    expect(idsOf((await upcoming())[0].pieces)).toEqual([...suit].sort());
    const other = [tops[1], pants[1], shoes[1]];
    expect(await reserveLook(user, day(40), other)).toEqual({ ok: true, day: day(40) });
    await saveEvent(user, wedding(40, { event: "Big wedding", occasion: "dinner", note: "at the lake" }), { from: day(40) });
    expect(await upcoming()).toEqual([expect.objectContaining({ event: "Big wedding", occasion: "dinner", note: "at the lake" })]);
    await as((tx) => changePlan(tx, user, day(40), { occasion: "celebration" }));
    const opened = await view(40);
    expect([opened.looks[0].role, idsOf(opened.looks[0].pieces)]).toEqual(["current", [...other].sort()]);
  });

  it("moves with the event, but never onto another event or over a look of the person", async () => {
    await saveEvent(user, wedding(40, { note: "outdoors" }), { itemIds: suit });
    await saveEvent(user, wedding(50, { event: "Gala" }));
    await as((tx) => undoSwap(tx, user, { choice: day(4), itemIds: [tops[1], pants[1], shoes[1]], releaseId: null }));
    const move = (to: number) => told(saveEvent(user, wedding(to, { note: "outdoors" }), { from: day(40) }));
    expect(await move(50)).toMatch(/“Gala” is already on/);
    expect(await move(4)).toMatch(/already chosen a look of your own/);
    expect(idsOf((await upcoming())[0].pieces)).toEqual([...suit].sort());
    expect(await move(41)).toBe("saved");
    expect(await row(40)).toBeUndefined();
    expect(await row(41)).toMatchObject({ event: "Wedding", note: "outdoors", currentLook: expect.arrayContaining(suit) });
  });

  it("may wait for a piece in the laundry or with a friend, and the page says what is missing", async () => {
    await place(suit[0], "laundry");
    await place(suit[1], "lent");
    expect(await told(saveEvent(user, wedding(10), { itemIds: suit }))).toBe("saved");
    const [event] = await upcoming();
    expect(event.missing).toHaveLength(2);
    const { looks: [look], notice } = await view(10);
    expect([idsOf(look.pieces), notice]).toEqual([[...suit].sort(), null]);
    expect(look.missing).toEqual(expect.arrayContaining([
      expect.objectContaining({ itemId: suit[0], block: "laundry", button: "It is back" }), expect.objectContaining({ itemId: suit[1], block: "lent", button: "It is back" }),
    ]));
    await as((tx) => releaseItem(tx, user, { choice: day(10), itemId: suit[0] }));
    expect((await view(10)).looks[0].missing).toEqual([expect.objectContaining({ itemId: suit[1] })]);
    await as((tx) => releaseItem(tx, user, { choice: day(10), itemId: suit[1] }));
    expect((await view(10)).looks[0].missing).toBeUndefined();
  });

  it("is never replaced, also on the day itself, where nothing in the laundry can be chosen any more", async () => {
    await saveEvent(user, wedding(0), { itemIds: suit });
    await place(suit[0], "laundry");
    const { looks: [look], notice } = await view(0);
    expect([look.role, idsOf(look.pieces), look.missing?.length, notice]).toEqual(["current", [...suit].sort(), 1, null]);
    expect(await told(reserveLook(user, day(0), suit))).not.toBe("saved");
    // Another week in the plan leaves it alone, too.
    const { view: week } = await as((tx) => planOpenDays(tx, user, true));
    expect(week.days[0]).toMatchObject({ event: "Wedding", state: "fixed", problem: expect.stringContaining("laundry") });
    expect(idsOf(week.days[0].pieces)).toEqual([...suit].sort());
  });

  it("can be changed piece by piece like any other", async () => {
    await saveEvent(user, wedding(40), { itemIds: suit });
    const answer = await as((tx) => swapPiece(tx, user, { choice: day(40), itemIds: suit, outId: shoes[0], preferredId: shoes[1], notToday: false, acceptMore: false }));
    expect(answer.ok).toBe(true);
    expect(idsOf((await upcoming())[0].pieces)).toEqual([tops[0], pants[0], shoes[1]].sort());
  });

  it("loses its place when one of its pieces is deleted", async () => {
    await saveEvent(user, wedding(40), { itemIds: suit });
    await as((tx) => deleteItem(tx, suit[0]));
    expect(await upcoming()).toEqual([expect.objectContaining({ event: "Wedding", pieces: [] })]);
  });
});

describe("what the other days know about it", () => {
  it("says on a look of the week before which pieces are reserved, and rules nothing out", async () => {
    await saveEvent(user, wedding(8), { itemIds: suit });
    const hintOf = async (ahead: number) => { await as((tx) => undoSwap(tx, user, { choice: day(ahead), itemIds: suit, releaseId: null })); return (await view(ahead)).looks[0].notes.hint ?? ""; };
    expect(await hintOf(0)).not.toContain("Wedding");
    expect(await hintOf(2)).toContain("Reserved for “Wedding” on");
    const week = await loadWeekPage(user);
    expect(week.days[2]).toMatchObject({ state: "fixed", problem: null });
    expect([week.days[0].repeats, week.days[2].repeats].map((text) => text?.includes("Wedding") ?? false)).toEqual([false, false]);
    await as((tx) => clearDay(tx, user, day(0)));
    expect((await loadWeekPage(user)).days[2].repeats).toContain("Reserved for “Wedding” on");
    expect(await as((tx) => reservedPieces(tx, user))).toEqual(Object.fromEntries(suit.map((id) => [id, expect.stringMatching(/^Reserved for “Wedding” on .+\.$/)])));
  });

  it("names the next event of a piece in the closet, and no past one", async () => {
    await saveEvent(user, wedding(30), { itemIds: suit });
    await saveEvent(user, wedding(20, { event: "Dinner" }), { itemIds: [suit[0], pants[1], shoes[1]] });
    await as((tx) => tx.insert(dayPlans).values({ userId: user, day: day(-3), event: "Birthday", currentLook: suit }));
    const reserved = await as((tx) => reservedPieces(tx, user));
    expect([reserved[suit[0]], reserved[suit[1]]]).toEqual([expect.stringContaining("Dinner"), expect.stringContaining("Wedding")]);
  });
});

describe("the reminder", () => {
  it("comes in time for each place, with a button for a single piece, and goes when it is back", async () => {
    await saveEvent(user, wedding(10), { itemIds: suit });
    expect(await loadReminders(user)).toEqual([]);
    await place(suit[0], "laundry");
    expect(await loadReminders(user)).toEqual([]);
    await place(suit[1], "lent");
    expect(await loadReminders(user)).toEqual([{ day: day(10), href: `/?tag=${day(10)}`, text: expect.stringMatching(/^Wedding in 10 days: .+ lent/), release: { itemId: suit[1], button: "It is back" } }]);
    await saveEvent(user, wedding(4), { from: day(10) });
    expect(await loadReminders(user)).toEqual([expect.objectContaining({ text: expect.stringContaining("in 4 days"), release: null })]);
    await place(suit[0], "available");
    await place(suit[1], "available");
    expect(await loadReminders(user)).toEqual([]);
  });

  it("does not come on the day itself, for a piece outside the look or for a day without an event", async () => {
    await saveEvent(user, wedding(0), { itemIds: suit });
    await saveEvent(user, wedding(3), { itemIds: [tops[1], pants[1], shoes[1]] });
    await as((tx) => undoSwap(tx, user, { choice: day(2), itemIds: suit, releaseId: null }));
    await place(suit[0], "laundry");
    expect(await loadReminders(user)).toEqual([]);
  });
});

describe("deleting an event", () => {
  it("leaves the look of a day in this week and takes a far one along, with its exclusions", async () => {
    await saveEvent(user, wedding(3), { itemIds: suit });
    await saveEvent(user, wedding(30), { itemIds: suit });
    await as((tx) => swapPiece(tx, user, { choice: day(30), itemIds: suit, outId: shoes[0], notToday: true, acceptMore: false }));
    expect(await as((tx) => tx.$count(dailyExclusions))).toBe(1);
    for (const ahead of [3, 30]) await as((tx) => deleteEvent(tx, user, day(ahead)));
    expect(await row(3)).toMatchObject({ event: null, currentLook: expect.arrayContaining(suit) });
    expect([await row(30), await as((tx) => tx.$count(dailyExclusions))]).toEqual([undefined, 0]);
  });

  it("never touches the diary, also when an event of today moves away", async () => {
    await saveEvent(user, wedding(0), { itemIds: suit });
    expect(await as((tx) => wearLook(tx, user, { choice: "today", itemIds: suit }))).toMatchObject({ ok: true });
    await saveEvent(user, wedding(20), { from: day(0) });
    expect([await as((tx) => tx.$count(wearLog)), (await row(0)).event]).toEqual([1, null]);
    await as((tx) => tx.insert(dayPlans).values({ userId: user, day: day(-3), event: "Birthday", currentLook: suit }));
    expect((await as((tx) => loadEvents(tx, user))).past).toEqual([expect.objectContaining({ event: "Birthday", ahead: -3, missing: [] })]);
    expect(await told(saveEvent(user, wedding(5), { from: day(-3) }))).toBe("This day is already over.");
    await as((tx) => deleteEvent(tx, user, day(-3)));
    expect(await as((tx) => tx.$count(dayPlans, and(eq(dayPlans.day, day(-3)), isNotNull(dayPlans.currentLook))))).toBe(1);
  });
});

describe("an event on a journey", () => {
  const LISBON = { name: "Lissabon, Portugal", latitude: 38.72, longitude: -9.13 };
  const travel = async () => {
    const saved = await createTrip(user, { place: LISBON, firstDay: day(20), lastDay: day(22), bag: "cabin", washes: false, occasion: "casual" });
    if (!saved.ok) throw new Error(saved.text);
    return saved.id;
  };

  it("puts its look on the packing list and has the weather there", async () => {
    const trip = await travel();
    const listed = async () => (await as((tx) => tx.select({ id: tripItems.itemId }).from(tripItems).where(and(eq(tripItems.tripId, trip), isNotNull(tripItems.itemId))))).map((e) => e.id!);
    const before = await listed();
    const extra = tops.find((id) => !before.includes(id))!;
    const look = [extra, pants[0], shoes[0]];
    expect(await told(saveEvent(user, wedding(21), { itemIds: look }))).toBe("saved");
    expect(await listed()).toEqual(expect.arrayContaining(look));
    expect(await loadDayPage(user, day(21))).toMatchObject({ event: "Wedding", trip: { id: trip }, weatherLine: expect.any(String) });
    expect((await loadTripPage(user, trip))!.days[1]).toMatchObject({ event: "Wedding", state: "fixed" });
  });

  it("outlives the journey with its look, while the other days go", async () => {
    const trip = await travel();
    await saveEvent(user, wedding(21), { itemIds: suit });
    await as((tx) => deleteTrip(tx, user, trip));
    expect(await as((tx) => tx.select({ day: dayPlans.day, event: dayPlans.event }).from(dayPlans))).toEqual([{ day: day(21), event: "Wedding" }]);
    expect(idsOf((await upcoming())[0].pieces)).toEqual([...suit].sort());
    expect((await view(21)).weatherLine).toBeNull();
  });
});
