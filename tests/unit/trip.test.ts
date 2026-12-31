import * as fc from "fast-check";
import { describe, expect, it, vi } from "vitest";
import { addDays, planDay } from "@/lib/domain/day";
import { clashInBag, litresIn, litresOf, pack, type Packing } from "@/lib/domain/pack";
import { checkLook, PairBook } from "@/lib/domain/rules";
import { bestLook, suggest } from "@/lib/domain/search";
import { daysBeyond, hasForecast, needsWeather, phaseOf, tripWeather, type TripWeather } from "@/lib/domain/trip";
import { itemIn, type Garment, type Look } from "@/lib/domain/types";
import { dayWeather, type Forecast } from "@/lib/domain/weather";
import type { PlanDay } from "@/lib/domain/week";
import { cases, toInput, toRow } from "../support/cases";
import { allRows, type Case, type Row } from "../support/oracle";
import { garment, input, RAINY_MORNING } from "../support/wardrobe";

const SEED = 20261231;
const RUNS = Number(process.env.PROPERTY_RUNS ?? 10_000) / 10;
const FIRST = "2027-01-10";
const SLOTS = ["top", "mid", "outer", "bottom", "dress", "shoes"] as const;
const toLook = (row: Row): Look => row.flatMap((itemId, i) => (itemId ? [{ slot: SLOTS[i], itemId }] : []));
const isMade = (row: Row, from: ReadonlySet<string>) => row.every((id) => id === null || from.has(id));

/** A wardrobe, a bag and the days of a journey. Some have a pinned piece or a look that stays, some pieces come along in any case. */
const journeys = fc.tuple(
  cases, fc.integer({ min: 3, max: 30 }), fc.array(fc.nat(11), { maxLength: 2 }),
  fc.array(fc.record({ pin: fc.option(fc.nat(11), { freq: 6 }), keep: fc.option(fc.nat(), { freq: 6 }) }), { minLength: 1, maxLength: 6 }),
).map(([base, litres, taken, days]) => {
  const id = (n: number) => base.garments[n % base.garments.length].id;
  return {
    base, litres, taken: taken.map(id),
    days: days.map((d, i) => {
      const own: Case = { ...base, pinnedId: d.pin === null ? null : id(d.pin) };
      const rows = allRows(own);
      return { day: addDays(FIRST, i), own, rows, kept: d.keep !== null && rows.length > 0 ? rows[d.keep % rows.length] : null };
    }),
  };
});

describe(`the bag against complete enumeration (seed ${SEED}, ${RUNS} cases)`, () => {
  it("holds every look, leaves no day empty without need, and is only too full when nothing can be left out", () => {
    const count = { fits: 0, tooFull: 0, empty: 0 };
    fc.assert(fc.property(journeys, ({ base, litres, taken, days }) => {
      const garments = new Map(base.garments.map((g) => [g.id, g]));
      const packed = pack({ litres, taken, patience: 60_000, days: days.map(({ day, own, kept }): PlanDay => ({ day, search: toInput(own), kept: kept && toLook(kept) })) });
      const must = new Set([...taken, ...days.flatMap((d) => [...(d.kept ?? []), d.own.pinnedId])].filter((id) => id !== null));
      for (const id of must) expect(packed.pieces).toContain(id);
      for (const { day, kept, rows } of days) {
        const look = packed.looks.get(day);
        if (!look) { expect(rows).toEqual([]); count.empty++; continue; }
        if (kept) expect(toRow(look)).toEqual(kept); else expect(rows.map(String)).toContain(String(toRow(look)));
        for (const { itemId } of look) expect(packed.pieces).toContain(itemId);
      }
      const onTheWay = packed.looks.get(FIRST);
      expect(packed.litres).toBeCloseTo(litresIn(packed.pieces, onTheWay, garments));
      if (packed.litres <= litres) return void count.fits++;
      count.tooFull++;
      for (const id of packed.pieces) {
        if (must.has(id) || onTheWay?.some((w) => w.itemId === id)) continue;
        const rest = new Set([...packed.pieces].filter((other) => other !== id));
        expect(days.some((d) => !d.kept && packed.looks.get(d.day) && !d.rows.some((row) => isMade(row, rest))), `${id} is not needed`).toBe(true);
      }
    }), { seed: SEED, numRuns: RUNS });
    console.log("journeys", count);
    expect(Math.min(...Object.values(count))).toBeGreaterThan(RUNS / 100);
  });
});

const many = (n: number, name: string, category: Garment["category"], more: Partial<Garment> = {}) => Array.from({ length: n }, (_, i) => garment(`${name}${i}`, category, { warmth: 2, ...more }));
const CLOSET = [...many(10, "shirt", "top"), ...many(5, "pants", "pants"), ...many(4, "shoes", "shoes")];
const days = (count: number, more: Partial<PlanDay> = {}, garments = CLOSET) => Array.from({ length: count }, (_, i): PlanDay => {
  const day = addDays(FIRST, i);
  return { day, search: input(garments, { needs: planDay({ occasion: "casual", commute: "walk", weather: null }), history: { today: day, wornCombos: new Map(), verdicts: new Map() } }), kept: null, ...more };
});
const pieces = ({ pieces: all }: Packing, name: string) => [...all].filter((id) => id.startsWith(name)).length;
const topOn = ({ looks }: Packing, ahead: number) => looks.get(addDays(FIRST, ahead))!.find((w) => w.slot === "top")!.itemId;

describe("a bag", () => {
  it("makes a week of different looks from few pieces, and takes more along when there is more room", () => {
    const [backpack, suitcase] = [10, 40].map((litres) => pack({ days: days(7), litres }));
    for (const packed of [backpack, suitcase]) expect(new Set([...packed.looks.values()].map((l) => String(toRow(l!)))).size).toBe(7);
    expect(backpack.litres).toBeLessThanOrEqual(10);
    expect(suitcase.litres).toBeLessThanOrEqual(40);
    expect(pieces(backpack, "shoes")).toBeLessThan(pieces(suitcase, "shoes"));
    expect(pieces(suitcase, "shirt")).toBe(7);
  });

  it("changes trousers and pullovers from day to day when a second one fits, although one would do", () => {
    const closet = [...CLOSET, ...many(4, "knit", "top", { layer: "mid" })];
    const cold = planDay({ occasion: "casual", commute: "walk", weather: RAINY_MORNING });
    const week = days(7, {}, closet).map((d) => ({ ...d, search: { ...d.search, needs: cold } }));
    const { looks } = pack({ days: week, litres: 20 });
    const all = [...looks.values()].map((look) => look!);
    for (const slot of ["bottom", "mid"] as const) {
      const worn = all.map((look) => itemIn(look, slot));
      expect(worn.filter((id, i) => id && id === worn[i - 1]), slot).toEqual([]);
    }
  });

  it("does not count what is worn on the way there", () => {
    const { litres, pieces: all } = pack({ days: days(1), litres: 1 });
    expect([litres, all.size]).toEqual([0, 3]);
  });

  it("takes along what the person put there, and uses it", () => {
    const packed = pack({ days: days(3), litres: 10, taken: ["shoes3", "shirt9"] });
    expect([...packed.pieces]).toEqual(expect.arrayContaining(["shoes3", "shirt9"]));
    expect(packed.litres).toBeLessThanOrEqual(10);
    expect([...packed.looks.values()].flat().map((w) => w!.itemId)).toContain("shirt9");
  });

  it("needs fewer tops when the person washes there, and brings none back before that", () => {
    const [once, washed] = [undefined, 4].map((washedAfter) => pack({ days: days(8, { washedAfter }), litres: 40 }));
    expect(pieces(once, "shirt")).toBe(8);
    const few = pack({ days: days(8, { washedAfter: 4 }), litres: 12 });
    for (let a = 0; a < 8; a++) for (let b = a + 1; b < Math.min(8, a + 4); b++) expect(topOn(few, a), `${a} and ${b}`).not.toBe(topOn(few, b));
    expect(pieces(few, "shirt")).toBeLessThan(8);
    expect(pieces(washed, "shirt")).toBeLessThanOrEqual(8);
  });

  it("does not begin with the top of the day before the journey", () => {
    const [yesterday] = days(1);
    const kept: Look = [{ slot: "top", itemId: "shirt0" }, { slot: "bottom", itemId: "pants0" }, { slot: "shoes", itemId: "shoes0" }];
    const packed = pack({ days: days(9), before: [{ ...yesterday, day: addDays(FIRST, -1), kept }], litres: 40 });
    expect(packed.pieces).not.toContain("shirt0");
  });

  it("has a look for every day and knows its pieces wherever the time runs out", () => {
    const litres = [0, 3, 6, 9, 15, 30, 60, 1_000].map((patience) => {
      let now = 0;
      const clock = vi.spyOn(performance, "now").mockImplementation(() => now++);
      const packed = pack({ days: days(6), litres: 10, patience });
      clock.mockRestore();
      const worn = [...packed.looks.values()].flatMap((look) => look!.map((w) => w.itemId));
      expect(packed.looks.size).toBe(6);
      expect([...packed.pieces].sort(), `after ${patience}`).toEqual([...new Set(worn)].sort());
      return packed.litres;
    });
    expect(litres[0]).toBeGreaterThan(10);
    expect(litres.at(-1)).toBeLessThanOrEqual(10);
  });

  it("comes to an end in good time with a large wardrobe and a long journey", () => {
    const closet = [...many(60, "shirt", "top"), ...many(20, "knit", "top", { layer: "mid" }), ...many(30, "pants", "pants"), ...many(20, "shoes", "shoes"), ...many(15, "coat", "outerwear")];
    const weather = RAINY_MORNING;
    const started = performance.now();
    const packed = pack({ litres: 20, days: days(14, {}, closet).map((d) => ({ ...d, search: { ...d.search, needs: planDay({ occasion: "casual", commute: "walk", weather }) } })) });
    // The limit of the function is 1.5 seconds, and the rest is for a slow machine.
    expect(performance.now() - started).toBeLessThan(6_000);
    expect([...packed.looks.values()].every(Boolean)).toBe(true);
  }, 20_000);
});

describe("a look of the AI and the bag", () => {
  const look = (top: number, pants = 0, shoes = 0): Look => [{ slot: "top", itemId: `shirt${top}` }, { slot: "bottom", itemId: `pants${pants}` }, { slot: "shoes", itemId: `shoes${shoes}` }];
  const [shirt, trousers, pair] = ["shirt0", "pants0", "shoes0"].map((id) => litresOf(CLOSET.find((g) => g.id === id)!));
  const clash = (litres: number, at: number, next: Look, certain: Look[], more: Partial<PlanDay> = {}, taken: string[] = []) => {
    const week = days(4, more);
    return clashInBag(week, new Map(certain.map((l, i) => [week[i].day, l])), week[at], next, { litres, taken });
  };
  it("joins as long as there is room, without what is worn on the way there", () => {
    expect(clash(shirt, 1, look(1), [look(0)])).toBeNull();
    expect(clash(shirt - 0.1, 1, look(1), [look(0)])).toBe("bag");
    expect(clash(shirt + trousers, 1, look(1, 1, 1), [look(0)])).toBe("bag");
    expect(clash(shirt + trousers + pair, 1, look(1, 1, 1), [look(0)])).toBeNull();
    // What comes along in any case needs its room too.
    expect(clash(shirt, 1, look(1), [look(0)], {}, ["shirt5"])).toBe("bag");
  });
  it("may join a bag that was too full before, when it needs nothing more", () => {
    expect(clash(1, 2, look(1, 1), [look(0, 1), look(1)], {}, ["shoes3"])).toBeNull();
  });
  it("may only bring a top back when no other one fits or when it is washed", () => {
    expect(clash(20, 2, look(1, 1), [look(0), look(1)])).toBe("top");
    expect(clash(2 * shirt + trousers - 0.1, 2, look(1, 1), [look(0), look(1)])).toBeNull();
    expect(clash(20, 3, look(0, 1), [look(0), look(1), look(2)], { washedAfter: 3 })).toBeNull();
    expect(clash(20, 2, look(1), [look(0), look(1)])).toBe("look");
  });
});

describe("a day of a journey", () => {
  const closet = [garment("tee", "top"), garment("shirt", "top"), garment("pants", "pants"), garment("shoes", "shoes"), garment("boots", "shoes")];
  const from = (...ids: string[]) => input(closet, { restrictions: { neverTerms: [], excludedToday: new Set(), pairs: [], packed: new Set(ids) } });
  const wear = (top: string): Look => [{ slot: "top", itemId: top }, { slot: "bottom", itemId: "pants" }, { slot: "shoes", itemId: "shoes" }];
  const against = (look: Look, { restrictions }: ReturnType<typeof from>) => checkLook(look, { garments: new Map(closet.map((g) => [g.id, g])), pairs: new PairBook([]), restrictions });

  it("only gets looks from the bag", () => {
    const bag = from("tee", "pants", "shoes");
    expect(toRow(bestLook(bag)!)).toEqual(toRow(wear("tee")));
    expect(bestLook(bag, [wear("tee")])).toBeNull();
    expect(against(wear("shirt"), bag)).toEqual([{ kind: "blocked", itemId: "shirt", block: "not_packed" }]);
    expect(against(wear("tee"), bag)).toEqual([]);
  });
  it("says which piece would have to come along when the bag alone gives no look", () => {
    const result = suggest(from("tee", "pants"));
    expect(result).toMatchObject({ conflict: { slots: ["shoes"], relaxation: { kind: "release", block: "not_packed", itemId: expect.stringMatching(/^(shoes|boots)$/) } } });
  });
});

const hours = (from: string, count: number, temperature: number): Forecast => ({
  timezone: "Europe/Lisbon",
  hours: Array.from({ length: count }, (_, d) => Array.from({ length: 24 }, (_, h) => ({
    time: `${addDays(from, d)}T${String(h).padStart(2, "0")}:00`, temperature, apparent: temperature, precipitation: 0, precipitationProbability: 0, wind: 5,
  }))).flat(),
});
const YEAR = 365;
const feels = (weather: TripWeather | null, day: string) => weather && dayWeather(weather, day)?.[0].feels;

describe("the weather of a journey", () => {
  const stay = { firstDay: "2027-01-12", lastDay: "2027-01-18" };
  const today = "2027-01-01";
  const forecast = hours(today, 16, 5);
  const archive = hours(addDays("2027-01-17", -YEAR), 2, 20);

  it("is the forecast as far as it reaches, and after that the one of the same days last year", () => {
    expect(daysBeyond(forecast, stay, today)).toEqual(["2027-01-17", "2027-01-18"]);
    const weather = tripWeather(stay, today, { before: null, forecast, archive });
    expect(weather).toMatchObject({ timezone: "Europe/Lisbon", lastYearFrom: "2027-01-17" });
    expect(["2027-01-12", "2027-01-16", "2027-01-17", "2027-01-18"].map((day) => feels(weather, day))).toEqual([5, 5, 20, 20]);
    // Only the days of the journey are kept.
    expect(feels(weather, "2027-01-11")).toBeUndefined();
    expect(hasForecast(weather, stay)).toBe(false);
  });

  it("says nothing about days nobody knows, and is complete once the forecast covers all of them", () => {
    const partly = tripWeather(stay, today, { before: null, forecast, archive: null });
    expect([partly!.lastYearFrom, feels(partly, "2027-01-17"), hasForecast(partly, stay)]).toEqual([null, undefined, false]);
    expect(tripWeather(stay, today, { before: null, forecast: null, archive: null })).toBeNull();
    const later = tripWeather(stay, "2027-01-04", { before: partly, forecast: hours("2027-01-04", 16, 7), archive: null });
    expect([later!.lastYearFrom, hasForecast(later, stay)]).toEqual([null, true]);
  });

  it("keeps the days that are over, and does not take a destination that is a day ahead for a gap", () => {
    const before = tripWeather(stay, "2027-01-12", { before: null, forecast: hours("2027-01-12", 16, 5), archive: null });
    const now = tripWeather(stay, "2027-01-15", { before, forecast: hours("2027-01-16", 16, 9), archive: null });
    expect(["2027-01-12", "2027-01-15", "2027-01-16"].map((day) => feels(now, day))).toEqual([5, 5, 9]);
    expect([now!.lastYearFrom, hasForecast(now, stay)]).toEqual([null, true]);
  });

  it("is asked for once an hour while a forecast can help, sooner after a failure, and never after the journey", () => {
    const now = Date.parse("2027-01-01T12:00:00Z");
    const ago = (minutes: number) => new Date(now - minutes * 60_000);
    const weather = tripWeather(stay, today, { before: null, forecast, archive });
    const asks = (values: { weather: TripWeather | null; weatherAt: Date | null }, on = today, at = stay) => needsWeather(at, values, on, now);
    expect([asks({ weather, weatherAt: ago(59) }), asks({ weather, weatherAt: ago(61) })]).toEqual([false, true]);
    expect([asks({ weather: null, weatherAt: null }), asks({ weather: null, weatherAt: ago(5) }), asks({ weather: null, weatherAt: ago(11) })]).toEqual([true, false, true]);
    expect(asks({ weather: null, weatherAt: null }, "2027-01-19")).toBe(false);
    // Months ahead last year does not change any more.
    const far = { firstDay: "2027-06-01", lastDay: "2027-06-02" };
    const known = tripWeather(far, today, { before: null, forecast: null, archive: hours(addDays("2027-06-01", -YEAR), 2, 20) });
    expect(asks({ weather: known, weatherAt: ago(60 * 24 * 30) }, today, far)).toBe(false);
  });

  it("knows whether a journey is ahead, now or over", () => {
    expect(["2027-01-11", "2027-01-12", "2027-01-18", "2027-01-19"].map((day) => phaseOf(stay, day))).toEqual(["ahead", "now", "now", "past"]);
  });
});
