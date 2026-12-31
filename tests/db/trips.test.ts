import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { dayPlans, profiles, tripItems, trips, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { addDays, type IsoDay } from "@/lib/domain/day";
import { env } from "@/lib/env";
import { changePlan, releaseItem, swapPiece, wearLook } from "@/lib/server/day-commands";
import { DayOutside, loadDayContext } from "@/lib/server/day-context";
import { buildDayView } from "@/lib/server/day-view";
import { deleteItem, setAvailability } from "@/lib/server/items";
import { localDay } from "@/lib/server/profile";
import {
  addOwnEntry, addPieces, changeEntry, closetFor, createTrip, deleteTrip, findTrip, keepBag, loadTripList, loadTripPage, onTrip, planTrip, removeEntry, updateTrip, type TripInput,
} from "@/lib/server/trips";
import { loadWeekPage, planOpenDays, setPurpose, swapDays, type WeekView } from "@/lib/server/week";
import { startMockWeather } from "../support/mock-weather";
import { createTestItem, createTestUser } from "../support/users";

let user: string, tops: string[], pants: string[], shoes: string[];
let weather: Awaited<ReturnType<typeof startMockWeather>>;
const as = <T>(work: (tx: Tx) => Promise<T>, who = user) => runAsUser(who, work);
const TODAY = localDay("Europe/Berlin");
const day = (ahead: number) => addDays(TODAY, ahead) as IsoDay;
const LISBON = { name: "Lissabon, Portugal", latitude: 38.71667, longitude: -9.13333 };
const input = (first: number, last: number, more: Partial<TripInput> = {}): TripInput => ({ place: LISBON, firstDay: day(first), lastDay: day(last), bag: "cabin", washes: false, occasion: "casual", ...more });

async function start(first = 3, last = 7, more: Partial<TripInput> = {}) {
  const saved = await createTrip(user, input(first, last, more));
  if (!saved.ok) throw new Error(saved.text);
  return saved.id;
}
const page = async (id: string) => (await loadTripPage(user, id))! as WeekView & { trip: NonNullable<WeekView["trip"]> };
const act = (id: string, work: Parameters<typeof onTrip>[3] extends (trip: infer T) => infer R ? (tx: Tx, trip: T) => R : never, who = user) => as((tx) => onTrip(tx, who, id, (trip) => work(tx, trip)), who);
const looks = (view: WeekView) => view.days.map((d) => d.pieces.map((p) => p.id).sort());
const listed = (view: { trip: NonNullable<WeekView["trip"]> }) => view.trip.entries.flatMap((e) => (e.piece ? [e.piece.id] : [])).sort();
const entryOf = (view: { trip: NonNullable<WeekView["trip"]> }, id: string) => view.trip.entries.find((e) => e.piece?.id === id)!;
/** As if the journey had begun some days ago. Nobody can enter that. */
const begin = (id: string, daysAgo: number) => as((tx) => tx.update(trips).set({ firstDay: day(-daysAgo) }).where(eq(trips.id, id)));

beforeAll(async () => { weather = await startMockWeather(0); env().weatherUrl = env().weatherArchiveUrl = `http://127.0.0.1:${weather.port}`; });
afterAll(() => weather.close());
beforeEach(async () => {
  Object.assign(weather.state, { down: false, calls: 0, asked: [] });
  user = await createTestUser();
  const add = (n: number, values: Parameters<typeof createTestItem>[1]) => Promise.all(Array.from({ length: n }, () => createTestItem(user, { warmth: 2, ...values })));
  tops = await add(9, { category: "top", layer: "base" });
  pants = await add(4, { category: "pants", layer: null });
  shoes = await add(3, { category: "shoes", layer: null });
});

describe("planning a journey", () => {
  it("gets the weather there, finds a look for every day and lists exactly what these looks need", async () => {
    const id = await start();
    const view = await page(id);
    expect(view.days.map((d) => [d.day, d.state, d.ahead])).toEqual([3, 4, 5, 6, 7].map((n) => [day(n), "planned", n]));
    expect(view.days.every((d) => d.weatherLine && d.trip?.id === id)).toBe(true);
    expect(new Set(looks(view).map(String)).size).toBe(5);
    expect(listed(view)).toEqual([...new Set(looks(view).flat())].sort());
    expect(view.trip).toMatchObject({ place: LISBON.name, phase: "ahead", hasWeather: true, lastYearFrom: null, isOutdated: false, room: 20 });
    expect(view.trip.litres).toBeLessThanOrEqual(20);
    expect(view.trip.entries.filter((e) => e.group === "worn").map((e) => e.piece!.id).sort()).toEqual(looks(view)[0]);
    expect(view.trip.entries.filter((e) => e.group === "own").map((e) => [e.label, e.count])).toEqual([["Underwear", 5], ["Socks", 5], ["Sleepwear", 1], ["Wash bag", 1], ["Charger", 1]]);
    // Only the rough place leaves the server and is stored.
    expect(weather.state.asked).toEqual([expect.objectContaining({ path: "/v1/forecast", latitude: "38.72", longitude: "-9.13", forecast_days: "16" })]);
    expect(await as((tx) => findTrip(tx, id))).toMatchObject({ latitude: 38.72, longitude: -9.13, settled: true });
  });

  it("takes the weather of last year where no forecast reaches, and says from which day on", async () => {
    const partly = await page(await start(13, 18));
    expect(partly.trip).toMatchObject({ hasWeather: true, isOutdated: false });
    expect([day(15), day(16)]).toContain(partly.trip.lastYearFrom);
    expect(weather.state.asked.map((a) => a.path)).toEqual(["/v1/forecast", "/v1/archive"]);
    expect(partly.days[0].weatherLine).not.toBe(partly.days[5].weatherLine);
    weather.state.asked = [];
    const far = await page(await start(100, 102));
    expect(far.trip.lastYearFrom).toBe(day(100));
    expect(weather.state.asked).toEqual([expect.objectContaining({ path: "/v1/archive", start_date: addDays(day(100), -365), end_date: addDays(day(102), -365) })]);
    expect(far.days.map((d) => d.mayChange)).toEqual([false, false, false]);
  });

  it("packs without the weather when nobody answers, and asks again later", async () => {
    weather.state.down = true;
    const id = await start();
    expect((await page(id)).trip).toMatchObject({ hasWeather: false });
    expect((await page(id)).days.every((d) => d.state === "planned" && d.weatherLine === null)).toBe(true);
    weather.state.down = false;
    await as((tx) => tx.update(trips).set({ weatherAt: new Date(Date.now() - 11 * 60_000) }).where(eq(trips.id, id)));
    // The forecast is there now, but the bag was packed without it. The app asks and changes nothing by itself.
    const [before, after] = [looks(await page(id)), await page(id)];
    expect(after.trip).toMatchObject({ hasWeather: true, isOutdated: true });
    expect(looks(after)).toEqual(before);
    const kept = await act(id, (tx, trip) => keepBag(tx, user, trip));
    expect(kept).toMatchObject({ ok: true, view: { trip: { isOutdated: false } } });
  });

  it("refuses days that make no sense, with a sentence about it", async () => {
    await start(3, 7);
    const refused = async (values: TripInput) => { const saved = await createTrip(user, values); return saved.ok ? "saved" : saved.text; };
    expect(await refused(input(7, 9))).toMatch(/^You are already away from .+: Lissabon, Portugal\.$/);
    expect(await refused(input(-1, 2))).toBe("The first day is in the past.");
    expect(await refused(input(12, 11))).toMatch(/^The last day must not be before the first one/);
    expect(await refused(input(20, 34))).toMatch(/14 days at most/);
    expect(await refused(input(325, 331))).toMatch(/too early/);
    expect(await as((tx) => tx.$count(trips))).toBe(1);
    expect(await refused(input(20, 33))).toBe("saved");
  });

  it("lets only one of two journeys at the same time through, also when both arrive at once", async () => {
    const saved = await Promise.all([createTrip(user, input(3, 5)), createTrip(user, input(4, 6))]);
    expect(saved.map((s) => s.ok).sort()).toEqual([false, true]);
  });

  it("needs a full closet for nothing: an open day says what is missing", async () => {
    await as(async (tx) => { for (const id of shoes) await deleteItem(tx, id); });
    const view = await page(await start());
    expect(view.days.every((d) => d.state === "open")).toBe(true);
    expect(listed(view)).toEqual([]);
  });
});

describe("the packing list", () => {
  it("keeps what is ticked off and what the person put there, also when everything is packed anew", async () => {
    const id = await start();
    const first = await page(id);
    const ticked = entryOf(first, looks(first)[2][0]);
    const extra = tops.find((top) => !listed(first).includes(top))!;
    await as((tx) => changeEntry(tx, id, ticked.id, { packed: true }));
    await act(id, (tx, trip) => addPieces(tx, user, trip, [extra]));
    await act(id, (tx, trip) => addOwnEntry(tx, user, trip, { label: "Reiseadapter", count: 2 }));
    const again = await act(id, (tx, trip) => planTrip(tx, user, trip, true));
    expect(again).toMatchObject({ ok: true, text: "5 days are planned." });
    const view = await page(id);
    expect(listed(view)).toEqual(expect.arrayContaining([ticked.piece!.id, extra]));
    expect(entryOf(view, ticked.piece!.id)).toMatchObject({ id: ticked.id, packed: true });
    expect(view.trip.entries.find((e) => e.label === "Reiseadapter")).toMatchObject({ count: 2, group: "own", packed: false });
    looks(view).forEach((look, i) => expect(look).not.toEqual(looks(first)[i]));
    expect(await as((tx) => closetFor(tx, user, id)).then((rest) => rest.map((p) => p.id).sort())).toEqual([...tops, ...pants, ...shoes].filter((p) => !listed(view).includes(p)).sort());
  });

  it("finds other looks when a piece stays at home, and leaves the choice of the person alone", async () => {
    const id = await start();
    const before = await page(id);
    const [chosen] = looks(before).slice(1, 2);
    await as((tx) => swapPiece(tx, user, { choice: day(4), itemIds: chosen, outId: chosen.find((p) => tops.includes(p))!, notToday: false, acceptMore: false }));
    const mine = (await page(id)).days[1];
    expect(mine.state).toBe("fixed");
    const top = mine.pieces.find((p) => tops.includes(p.id))!.id;
    const other = looks(before)[3].find((p) => tops.includes(p))!;
    for (const piece of [top, other]) {
      const answer = await act(id, async (tx, trip) => { const entry = (await tx.select().from(tripItems).where(eq(tripItems.itemId, piece)))[0]; return removeEntry(tx, user, trip, entry.id); });
      expect(answer!.ok).toBe(true);
    }
    const after = await page(id);
    expect(after.days[1]).toMatchObject({ state: "fixed", problem: expect.stringMatching(/packing list|not packed|bag/i) });
    expect(looks(after)[1]).toContain(top);
    expect(looks(after)[3]).not.toContain(other);
    expect(after.days[3]).toMatchObject({ state: "planned", problem: null });
    // Packing again takes the chosen look along, because the person decided on it.
    await act(id, (tx, trip) => planTrip(tx, user, trip, false));
    const packed = await page(id);
    expect(listed(packed)).toContain(top);
    expect(packed.days[1]).toMatchObject({ state: "fixed", problem: null });
  });

  it("loses a deleted piece, and says so when one is in the laundry", async () => {
    const id = await start();
    const before = await page(id);
    const [gone, washed] = [2, 3].map((i) => looks(before)[i].find((p) => tops.includes(p))!);
    await as((tx) => deleteItem(tx, gone));
    await as((tx) => setAvailability(tx, washed, "laundry"));
    const after = await page(id);
    expect(listed(after)).not.toContain(gone);
    expect(after.days[2].state).toBe("open");
    expect(entryOf(after, washed).problem).toMatch(/laundry/i);
    expect(after.days[3].problem).toMatch(/laundry/i);
  });

  it("holds clothes or own words, never both or neither, and a piece only once", async () => {
    const id = await start();
    const code = (values: object) => as((tx) => tx.insert(tripItems).values({ userId: user, tripId: id, ...values })).then(() => "saved", (e) => (e.cause?.code ?? e.code) as string);
    const [here] = listed(await page(id));
    expect(await Promise.all([code({}), code({ label: "x", itemId: tops[0] }), code({ itemId: here }), code({ label: "" })])).toEqual(["23514", "23514", "23505", "23514"]);
  });
});

describe("on the way", () => {
  it("plans only from the bag, with the weather at the destination, everywhere in the app", async () => {
    const id = await start(0, 4);
    await begin(id, 1);
    const view = await page(id);
    expect(view.trip.phase).toBe("now");
    expect(view.days[0]).toMatchObject({ state: "past", ahead: -1, pieces: [] });
    const bag = listed(view);
    const today = await as(async (tx) => buildDayView(tx, await loadDayContext(tx, user, "today")));
    expect(today.trip).toEqual({ id, place: LISBON.name });
    expect(today.weatherLine).toBeTruthy();
    for (const look of today.looks) for (const { id: piece } of look.pieces) expect(bag).toContain(piece);
    const week = await loadWeekPage(user);
    expect(week.trip).toBeNull();
    expect(week.days.map((d) => d.trip?.id ?? null)).toEqual([id, id, id, id, id, null, null]);
    const again = await act(id, (tx, trip) => planTrip(tx, user, trip, true));
    for (const piece of looks(again!.view).flat()) expect(bag).toContain(piece);
    expect(listed(await page(id))).toEqual(bag);
    // At home the whole closet is there again.
    const filled = await as((tx) => planOpenDays(tx, user, false));
    expect(filled.view.days.slice(5).every((d) => d.state === "planned" && d.weatherLine === null)).toBe(true);
  });

  it("offers a piece from home when nothing in the bag fits, and puts it on the list", async () => {
    const id = await start(0, 2);
    const list = await page(id);
    await as(async (tx) => { for (const pair of listed(list).filter((p) => shoes.includes(p))) await tx.delete(tripItems).where(eq(tripItems.itemId, pair)); });
    const stuck = await as(async (tx) => buildDayView(tx, await loadDayContext(tx, user, "tomorrow")));
    expect(stuck).toMatchObject({ looks: [], conflict: { fix: { kind: "release" } } });
    const { fix } = stuck.conflict!;
    expect(fix!.button).toMatch(/along/i);
    await as((tx) => releaseItem(tx, user, { choice: "tomorrow", itemId: (fix as { itemId: string }).itemId }));
    const free = await as(async (tx) => buildDayView(tx, await loadDayContext(tx, user, "tomorrow")));
    expect(free.looks.length).toBeGreaterThan(0);
    expect(await as((tx) => tx.select().from(tripItems).where(eq(tripItems.itemId, (fix as { itemId: string }).itemId)))).toMatchObject([{ byHand: true, packed: false }]);
  });

  it("swaps days and changes the plan of a day like the week, but not of a day that is over", async () => {
    const id = await start(0, 4);
    await begin(id, 1);
    const before = await page(id);
    const swapped = await act(id, (tx, trip) => swapDays(tx, user, day(1), day(3), trip));
    expect(swapped!.ok).toBe(true);
    expect([looks(swapped!.view)[2], looks(swapped!.view)[4]]).toEqual([looks(before)[4], looks(before)[2]]);
    expect(await act(id, (tx, trip) => swapDays(tx, user, day(-1), day(3), trip))).toMatchObject({ ok: false });
    expect(await act(id, (tx, trip) => setPurpose(tx, user, day(-1), { occasion: "sport", note: "" }, trip))).toMatchObject({ ok: false });
    const named = await act(id, (tx, trip) => setPurpose(tx, user, day(2), { occasion: "casual", note: "Museum" }, trip));
    expect(named).toMatchObject({ ok: true, view: { days: expect.arrayContaining([expect.objectContaining({ day: day(2), note: "Museum" })]) } });
  });

  it("opens a day far ahead only when it belongs to a journey", async () => {
    await expect(as((tx) => loadDayContext(tx, user, day(30)))).rejects.toBeInstanceOf(DayOutside);
    await start(28, 32);
    expect((await as((tx) => loadDayContext(tx, user, day(30)))).weatherSource).toEqual({ kind: "last_year", place: LISBON.name });
    await expect(as((tx) => loadDayContext(tx, user, day(33)))).rejects.toBeInstanceOf(DayOutside);
  });

  it("follows the occasion of the journey, not the usual week at home", async () => {
    await as((tx) => tx.update(profiles).set({ weekOccasions: Array(7).fill("work") }));
    const id = await start(1, 3, { occasion: "culture" });
    expect((await page(id)).days.map((d) => d.occasion)).toEqual(["culture", "culture", "culture"]);
    expect((await loadWeekPage(user)).days.map((d) => d.occasion)).toEqual(["work", "culture", "culture", "culture", "work", "work", "work"]);
  });
});

describe("changing and deleting a journey", () => {
  it("frees the days that no longer belong to it, and leaves the diary alone", async () => {
    const id = await start(0, 9);
    const view = await page(id);
    await as((tx) => wearLook(tx, user, { choice: "today", itemIds: looks(view)[0] }));
    await as((tx) => changePlan(tx, user, day(2), { note: "Markt" }));
    expect((await updateTrip(user, id, input(0, 4))).ok).toBe(true);
    const planned = () => as((tx) => tx.select().from(dayPlans)).then((rows) => rows.filter((r) => r.currentLook || r.plannedLook).map((r) => r.day).sort());
    expect(await planned()).toEqual([0, 1, 2, 3, 4].map(day));
    // The first days had their look before, so the change of the last day needs no new ones for them.
    await as((tx) => deleteTrip(tx, user, id));
    expect(await planned()).toEqual([day(0)]);
    expect(await as((tx) => tx.$count(tripItems))).toBe(0);
    expect(await as((tx) => tx.$count(wearLog))).toBe(1);
    expect((await loadWeekPage(user)).days[2]).toMatchObject({ state: "open", note: "Markt", trip: null });
    expect(await loadTripPage(user, id)).toBeNull();
    await as((tx) => deleteTrip(tx, user, id));
  });

  it("asks for new weather only when place or days change, and packs into another bag", async () => {
    const id = await start(3, 9, { bag: "suitcase" });
    const large = await page(id);
    weather.state.asked = [];
    expect((await updateTrip(user, id, input(3, 9, { bag: "backpack" }))).ok).toBe(true);
    const small = await page(id);
    expect(weather.state.asked).toEqual([]);
    expect(small.trip.litres).toBeLessThanOrEqual(10);
    expect(small.trip.litres).toBeLessThan(large.trip.litres);
    expect((await updateTrip(user, id, input(3, 9, { bag: "backpack", place: { name: "Porto", latitude: 41.15, longitude: -8.61 } }))).ok).toBe(true);
    expect(weather.state.asked).toHaveLength(1);
    expect((await page(id)).trip.place).toBe("Porto");
  });

  it("counts underwear and socks anew for other days, but not what the person has counted or ticked off", async () => {
    const id = await start(3, 9);
    const counts = async () => Object.fromEntries((await page(id)).trip.entries.filter((e) => !e.piece).map((e) => [e.label, e.count]));
    const own = async (label: string) => (await page(id)).trip.entries.find((e) => e.label === label)!.id;
    await act(id, (tx, trip) => addOwnEntry(tx, user, trip, { label: "Books", count: 7 }));
    await updateTrip(user, id, input(3, 3));
    expect(await counts()).toEqual({ Underwear: 1, Socks: 1, Sleepwear: 1, "Wash bag": 1, Charger: 1, Books: 7 });
    await updateTrip(user, id, input(3, 9));
    expect(await counts()).toEqual({ Underwear: 7, Socks: 7, Sleepwear: 1, "Wash bag": 1, Charger: 1, Books: 7 });
    await as((tx) => own("Socks").then((entry) => changeEntry(tx, id, entry, { count: 9 })));
    await updateTrip(user, id, input(3, 9, { washes: true }));
    expect(await counts()).toMatchObject({ Underwear: 5, Socks: 9 });
    await as((tx) => own("Underwear").then((entry) => changeEntry(tx, id, entry, { packed: true })));
    await updateTrip(user, id, input(3, 5));
    expect(await counts()).toMatchObject({ Underwear: 5, Socks: 9 });
  });

  it("keeps the first day of a journey that has begun, and changes none that is over", async () => {
    const id = await start(0, 4);
    await begin(id, 2);
    expect(await updateTrip(user, id, input(1, 4))).toEqual({ ok: false, text: "The trip has already begun. The first day stays." });
    expect((await updateTrip(user, id, { ...input(0, 5), firstDay: day(-2) })).ok).toBe(true);
    await as((tx) => tx.update(trips).set({ firstDay: day(-9), lastDay: day(-3) }));
    expect(await updateTrip(user, id, { ...input(0, 5), firstDay: day(-9) })).toEqual({ ok: false, text: "This trip is over and can no longer be changed." });
    expect(await act(id, (tx, trip) => planTrip(tx, user, trip, true))).toMatchObject({ ok: false });
    expect((await page(id)).trip.phase).toBe("past");
  });

  it("lists the next journey first and those that are over at the end", async () => {
    const [later, sooner] = [await start(20, 22), await start(3, 5)];
    const over = await start(10, 12);
    await as((tx) => tx.update(trips).set({ firstDay: day(-9), lastDay: day(-3) }).where(eq(trips.id, over)));
    const { trips: list } = await as((tx) => loadTripList(tx, user));
    expect(list.map((trip) => [trip.id, trip.phase, trip.inDays])).toEqual([[sooner, "ahead", 3], [later, "ahead", 20], [over, "past", -9]]);
    expect(list[0]).toMatchObject({ packed: 0, entries: expect.any(Number) });
  });
});

describe("the journeys of somebody else", () => {
  it("cannot be seen, changed, planned or deleted, and no foreign piece joins an own list", async () => {
    const [mine, id] = [user, await start()];
    const before = await page(id);
    const entry = before.trip.entries[0].id;
    user = await createTestUser();
    expect(await loadTripPage(user, id)).toBeNull();
    expect(await updateTrip(user, id, input(3, 7))).toMatchObject({ ok: false });
    expect(await act(id, (tx, trip) => planTrip(tx, user, trip, true))).toBeNull();
    await as((tx) => changeEntry(tx, id, entry, { packed: true }));
    await as((tx) => deleteTrip(tx, user, id));
    await as((tx) => tx.insert(tripItems).values({ userId: user, tripId: id, label: "x" })).then(() => expect.unreachable(), (e) => expect(e.cause?.code).toBe("23503"));
    const own = await start();
    const answer = await act(own, (tx, trip) => addPieces(tx, user, trip, [tops[0], randomUUID()]));
    expect(listed(answer!.view as Parameters<typeof listed>[0])).toEqual([]);
    expect(await as((tx) => closetFor(tx, user, id))).toEqual([]);
    user = mine;
    expect(await page(id)).toEqual(before);
  });
});
