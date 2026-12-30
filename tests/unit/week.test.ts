import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { addDays, isIsoDay, planDay, weekdayOf } from "@/lib/domain/day";
import { checkLook } from "@/lib/domain/rules";
import { bestLook } from "@/lib/domain/search";
import type { Garment, Look } from "@/lib/domain/types";
import type { DayWeather } from "@/lib/domain/weather";
import { clashOf, misfitOf, planWeek, repeatOf, type PlanDay } from "@/lib/domain/week";
import { localDay } from "@/lib/server/profile";
import { cases, toInput, toRow } from "../support/cases";
import { allRows, rowDistance, type Case, type Row } from "../support/oracle";
import { garment, input, RAINY_MORNING } from "../support/wardrobe";

const SEED = 20261230;
const RUNS = Number(process.env.PROPERTY_RUNS ?? 10_000) / 5;
const FIRST = "2026-12-28";

/** Top and dress of a look: what the week shows once. */
const worn = (row: Row) => [row[0], row[4]].filter((id) => id !== null);

/** A wardrobe and some days of it. Every day has its own exclusions and its own pinned piece; some have a look that stays. */
const weeks = fc.tuple(cases, fc.array(fc.record({
  excluded: fc.array(fc.nat(11), { maxLength: 1 }), pin: fc.option(fc.nat(11), { freq: 4 }), keep: fc.option(fc.nat(), { freq: 5 }),
}), { minLength: 2, maxLength: 7 })).map(([base, days]) => days.map((d, i) => {
  const id = (n: number) => base.garments[n % base.garments.length].id;
  const own: Case = { ...base, excluded: d.excluded.map(id), pinnedId: d.pin === null ? null : id(d.pin) };
  const rows = allRows(own);
  const kept = d.keep !== null && rows.length > 0 ? rows[d.keep % rows.length] : null;
  return { day: addDays(FIRST, i), own, rows, kept };
}));
const SLOTS = ["top", "mid", "outer", "bottom", "dress", "shoes"] as const;
const toLook = (row: Row): Look => row.flatMap((itemId, i) => (itemId ? [{ slot: SLOTS[i], itemId }] : []));

describe(`the plan of a week against complete enumeration (seed ${SEED}, ${RUNS} cases each)`, () => {
  it("only plans what may be worn, leaves no day empty without need, and repeats something only when there is no other way", async () => {
    const count = { empty: 0, topTwice: 0, lookTwice: 0, allDifferent: 0 };
    await fc.assert(fc.property(weeks, (week) => {
      const planned = planWeek(week.map(({ day, own, kept }): PlanDay => ({ day, search: toInput(own), kept: kept && toLook(kept) })));
      const days = week.map((d) => ({ ...d, row: planned.get(d.day) ? toRow(planned.get(d.day)!) : null }));
      let [topTwice, lookTwice] = [false, false];
      for (const d of days) {
        if (d.kept) { expect(d.row).toEqual(d.kept); continue; }
        if (!d.row) { expect(d.rows).toEqual([]); count.empty++; continue; }
        expect(d.rows.map((r) => r.join())).toContain(d.row.join());
      }
      /** Could this day have had something the other days do not have? */
      const couldDiffer = (d: (typeof days)[number], once: boolean) => {
        const others = days.filter((o) => o !== d);
        const used = new Set(others.flatMap((o) => (o.row ? worn(o.row) : [])));
        const pinned = new Set(others.map((o) => o.own.pinnedId));
        return d.rows.some((r) => others.every((o) => !o.row || rowDistance(o.row, r) > 0)
          && (!once || worn(r).every((id) => id === d.own.pinnedId || (!used.has(id) && !pinned.has(id)))));
      };
      for (const [i, a] of days.entries()) for (const b of days.slice(i + 1)) {
        if (!a.row || !b.row || (a.kept && b.kept)) continue;
        const open = [a, b].filter((d) => !d.kept);
        if (rowDistance(a.row, b.row) === 0) { lookTwice = true; expect(open.some((d) => !couldDiffer(d, false))).toBe(true); }
        const again = worn(a.row).find((id) => worn(b.row!).includes(id));
        if (again && rowDistance(a.row, b.row) > 0) { topTwice = true; expect(open.some((d) => d.own.pinnedId === again || !couldDiffer(d, true))).toBe(true); }
      }
      count[lookTwice ? "lookTwice" : topTwice ? "topTwice" : "allDifferent"]++;
    }), { seed: SEED, numRuns: RUNS });
    console.log("weeks", count);
    expect(Math.min(...Object.values(count))).toBeGreaterThan(RUNS / 100);
  });

  it("finds another look when the person asks again, as long as the wardrobe has one", async () => {
    let changed = 0;
    await fc.assert(fc.property(weeks, (week) => {
      const days = week.map(({ day, own }): PlanDay => ({ day, search: toInput(own), kept: null }));
      const before = planWeek(days);
      const after = planWeek(days.map((d) => ({ ...d, before: before.get(d.day) })));
      for (const { day, own, rows } of week) {
        const [old, now] = [before.get(day), after.get(day)].map((look) => (look ? toRow(look) : null));
        if (!old || !now) { expect(now).toEqual(old); continue; }
        if (rowDistance(old, now) > 0) { changed++; continue; }
        const others = week.filter((d) => d.day !== day).flatMap((d) => (after.get(d.day) ? [toRow(after.get(d.day)!)] : []));
        const used = new Set([...others.flatMap(worn), ...week.filter((d) => d.day !== day).map((d) => d.own.pinnedId)]);
        expect(rows.filter((r) => [...others, old].every((o) => rowDistance(o, r) > 0) && worn(r).every((id) => id === own.pinnedId || !used.has(id)))).toEqual([]);
      }
    }), { seed: SEED, numRuns: RUNS / 2 });
    expect(changed).toBeGreaterThan(RUNS / 2);
  });
});

const SHIRTS = Array.from({ length: 7 }, (_, i) => garment(`shirt${i}`, "top"));
const PAIRS_OF_TWO = (["pants", "shoes"] as const).flatMap((category) => [0, 1].map((i) => garment(`${category}${i}`, category)));
const plan = (garments: Garment[], days: Partial<PlanDay>[] = Array(7).fill({})) => {
  const week = days.map((d, i): PlanDay => { const day = addDays(FIRST, i); return { day, search: input(garments, { history: { today: day, wornCombos: new Map(), verdicts: new Map() } }), kept: null, ...d }; });
  const looks = planWeek(week);
  return { week, looks, ids: week.map((d) => looks.get(d.day)?.map((w) => w.itemId) ?? []) };
};

describe("the plan of a week", () => {
  it("does not take the same trousers and shoes on two days in a row when there are others", () => {
    const { ids } = plan([...SHIRTS, ...PAIRS_OF_TWO]);
    for (let i = 1; i < ids.length; i++) expect(ids[i].filter((id) => ids[i - 1].includes(id))).toEqual([]);
  });

  it("takes the only winter coat on every cold day, and still changes the trousers and the shoes under it", () => {
    const cold: DayWeather = RAINY_MORNING.map((p) => ({ ...p, feels: -4, temperature: -4, rain: false }));
    const needs = planDay({ occasion: "casual", commute: "walk", weather: cold });
    const wardrobe = [...SHIRTS, ...PAIRS_OF_TWO, garment("coat", "outerwear", { warmth: 5 }), garment("windbreaker", "outerwear", { warmth: 1, colorName: "green" })]
      .map((g) => ({ ...g, warmth: g.warmth ?? 2 }));
    const taste = { contrast: 0, favoriteColors: ["green"], styleTags: [], learned: new Map([["item:windbreaker", 0.5]]) };
    const { ids } = plan(wardrobe, Array.from({ length: 7 }, (_, i) => ({
      search: input(wardrobe, { needs, taste, history: { today: addDays(FIRST, i), wornCombos: new Map(), verdicts: new Map() } }),
    })));
    expect(ids.map((day) => day.includes("coat"))).toEqual(Array(7).fill(true));
    for (let i = 1; i < ids.length; i++) expect(ids[i].filter((id) => ids[i - 1].includes(id))).toEqual(["coat"]);
  });

  it("takes a warmer jacket on a cold day before it takes the warm trousers of the day before", () => {
    const cold: DayWeather = RAINY_MORNING.map((p) => ({ ...p, feels: 0, temperature: 0, rain: false }));
    const needs = planDay({ occasion: "casual", commute: "walk", weather: cold });
    const wardrobe = [
      ...SHIRTS.map((g) => ({ ...g, warmth: 2 })), garment("shoes", "shoes"), garment("thick", "pants", { warmth: 5 }), garment("thin", "pants", { warmth: 1 }),
      garment("light", "outerwear", { warmth: 2, colorName: "green", wearCount: 30 }), garment("coat", "outerwear", { warmth: 5, formality: 4 }),
    ];
    const taste = { contrast: 0, favoriteColors: ["green"], styleTags: [], learned: new Map([["item:light", 1], ["color:green", 1]]) };
    const { ids } = plan(wardrobe, [0, 1].map((i) => ({
      search: input(wardrobe, { needs, taste, history: { today: addDays(FIRST, i), wornCombos: new Map(), verdicts: new Map() } }),
    })));
    expect(ids.map((day) => day.filter((id) => !/^sh/.test(id)).sort())).toEqual([["light", "thick"], ["coat", "thin"]]);
  });

  it("changes even the favourite trousers from one day to the next", () => {
    const wardrobe = [...SHIRTS, ...PAIRS_OF_TWO, garment("favourite", "pants", { colorName: "green" })];
    const taste = { contrast: 0, favoriteColors: ["green"], styleTags: [], learned: new Map([["item:favourite", 0.7]]) };
    const { ids } = plan(wardrobe, Array.from({ length: 7 }, (_, i) => ({
      search: input(wardrobe, { taste, history: { today: addDays(FIRST, i), wornCombos: new Map(), verdicts: new Map() } }),
    })));
    expect(ids.map((day) => day.includes("favourite"))).toEqual([true, false, true, false, true, false, true]);
  });

  it("gives the best clothes to the most formal day, also when it comes last", () => {
    const suit = garment("suit", "top", { formality: 5 });
    const needs = (occasion: "casual" | "celebration") => planDay({ occasion, commute: "walk", weather: null });
    const wardrobe = [suit, garment("tee", "top", { formality: 2 }), ...PAIRS_OF_TWO];
    const { ids } = plan(wardrobe, (["casual", "celebration"] as const).map((o) => ({ search: input(wardrobe, { needs: needs(o) }) })));
    expect(ids[1]).toContain("suit");
    expect(ids[0]).toContain("tee");
  });

  it("keeps a pinned shirt free for its day", () => {
    const wardrobe = [garment("best", "top", { formality: 4 }), garment("other", "top", { formality: 1 }), ...PAIRS_OF_TWO];
    const { ids } = plan(wardrobe, [{}, { search: input(wardrobe, { pinnedId: "best" }) }]);
    expect(ids.map((day) => day.includes("best"))).toEqual([false, true]);
  });

  it("finds the last possible look behind sixty better shirts that do not go with the only shoes", () => {
    const loved = Array.from({ length: 60 }, (_, i) => garment(`loved${i}`, "top", { colorName: "green" }));
    const wardrobe = [...loved, garment("plain0", "top"), garment("plain1", "top"), garment("pants", "pants"), garment("shoes", "shoes")];
    const search = input(wardrobe, {
      taste: { contrast: 0, favoriteColors: ["green"], styleTags: [], learned: new Map() },
      restrictions: { neverTerms: [], excludedToday: new Set(), pairs: loved.map((g) => ({ itemA: g.id, itemB: "shoes", relation: "never_together" as const })) },
    });
    const first = bestLook(search)!;
    const second = bestLook(search, [first])!;
    expect([first, second].map((look) => look.find((w) => w.slot === "top")!.itemId).sort()).toEqual(["plain0", "plain1"]);
    expect(bestLook(search, [first, second])).toBeNull();
  });

  it("names the earlier day that a look or a shirt comes back from", () => {
    const byId = new Map([...SHIRTS, ...PAIRS_OF_TWO, garment("coat", "outerwear")].map((g) => [g.id, g]));
    const look = (...ids: string[]): Look => ids.map((itemId) => ({ slot: byId.get(itemId)!.category === "top" ? "top" : byId.get(itemId)!.category === "pants" ? "bottom" : byId.get(itemId)!.category === "outerwear" ? "outer" : "shoes", itemId }));
    const days = [
      { day: "2026-12-28", look: look("shirt0", "pants0", "shoes0") }, { day: "2026-12-29", look: null },
      // A coat on top does not make it a new look.
      { day: "2026-12-30", look: look("shirt0", "pants0", "shoes0", "coat") },
      { day: "2026-12-31", look: look("shirt0", "pants1", "shoes0") }, { day: "2027-01-01", look: look("shirt1", "pants1", "shoes1") },
    ];
    expect(days.map((d) => repeatOf(days, d.day, byId))).toEqual([null, null, { day: "2026-12-28", what: "look" }, { day: "2026-12-28", what: "top" }, null]);
  });
});

describe("a look of the AI in a week", () => {
  const top = (n: number, more = "0"): Look => [{ slot: "top", itemId: `shirt${n}` }, { slot: "bottom", itemId: `pants${more}` }, { slot: "shoes", itemId: `shoes${more}` }];
  const days = (count: number, garments: Garment[], more: Partial<PlanDay>[] = []) => Array.from({ length: count }, (_, i): PlanDay => ({ day: addDays(FIRST, i), search: input(garments), kept: null, ...more[i] }));
  const all = [...SHIRTS, ...PAIRS_OF_TWO];
  const clash = (week: PlanDay[], look: Look, at = 1, looks: Record<string, Look> = { [FIRST]: top(0) }) => clashOf(week, new Map(Object.entries(looks)), week[at], look);

  it("may not repeat a look, nor a top as long as there are enough of them", () => {
    expect(clash(days(3, all), top(1))).toBeNull();
    expect(clash(days(3, all), top(0, "1"))).toBe("top");
    expect(clash(days(3, all), [...top(0), { slot: "outer", itemId: "coat" }], 1)).toBe("look");
    expect(clash(days(3, all, [{ kept: top(2) }]), top(2, "1"), 1, {})).toBe("top");
    expect(clash(days(3, all, [{}, { before: top(1) }]), top(1))).toBe("before");
  });
  it("may bring a top back in a small wardrobe, but never the whole look", () => {
    const few = [...SHIRTS.slice(0, 2), ...PAIRS_OF_TWO];
    expect(clash(days(3, few), top(0, "1"))).toBeNull();
    expect(clash(days(3, few), top(0))).toBe("look");
    // Seven hang there, but only two can be worn.
    const washed = all.map((g) => (/shirt[2-6]/.test(g.id) ? { ...g, availability: "laundry" as const } : g));
    expect(clash(days(3, washed), top(0, "1"))).toBeNull();
  });
  it("leaves a pinned shirt to its day, and lets that day wear it", () => {
    const week = days(3, all, [{}, {}, { search: input(all, { pinnedId: "shirt5" }) }]);
    expect(clash(week, top(5))).toBe("top");
    expect(clash(week, top(5), 2)).toBeNull();
    expect(clash(week, top(5), 2, { [FIRST]: top(5, "1") })).toBeNull();
  });
});

describe("a look and the weather that has changed since", () => {
  const at = (feels: number, rain = false): DayWeather => RAINY_MORNING.map((p) => ({ ...p, feels, temperature: feels, rain }));
  const tee = garment("tee", "top", { warmth: 1 }), knit = garment("knit", "top", { layer: "mid", warmth: 5 }), pants = garment("pants", "pants", { warmth: 2 });
  const shoes = garment("shoes", "shoes"), coat = garment("coat", "outerwear", { warmth: 5, waterproof: false }), rainCoat = garment("rainCoat", "outerwear", { warmth: 2, waterproof: true });
  const slot = { tee: "top", knit: "mid", pants: "bottom", shoes: "shoes", coat: "outer", rainCoat: "outer" } as const;
  const hint = (weather: DayWeather | null, ids: (keyof typeof slot)[], wardrobe: Garment[] = [tee, knit, pants, shoes, coat, rainCoat]) =>
    misfitOf(input(wardrobe, { needs: planDay({ occasion: "casual", commute: "walk", weather }) }), ids.map((itemId) => ({ slot: slot[itemId], itemId })));

  it("says what is wrong when the wardrobe has something better", () => {
    expect(hint(at(18, true), ["tee", "pants", "shoes"])).toBe("rain");
    expect(hint(at(18, true), ["tee", "pants", "shoes", "coat"])).toBe("rain");
    expect(hint(at(0), ["tee", "pants", "shoes"])).toBe("cold");
    expect(hint(at(30), ["tee", "knit", "pants", "shoes"])).toBe("warm");
  });
  it("keeps quiet when the look suits, when nothing better hangs there and when a value is unknown", () => {
    expect(hint(null, ["tee", "pants", "shoes"])).toBeNull();
    expect(hint(at(24), ["tee", "pants", "shoes"])).toBeNull();
    expect(hint(at(18, true), ["tee", "pants", "shoes", "rainCoat"])).toBeNull();
    expect(hint(at(18, true), ["tee", "pants", "shoes"], [tee, pants, shoes, coat])).toBeNull();
    expect(hint(at(18, true), ["tee", "pants", "shoes"], [tee, pants, shoes, { ...rainCoat, availability: "lent" }])).toBeNull();
    expect(hint(at(0), ["tee", "pants", "shoes"], [tee, pants, shoes])).toBeNull();
    expect(hint(at(0), ["tee", "pants", "shoes"], [{ ...tee, warmth: null }, pants, shoes, coat])).toBeNull();
    expect(hint(at(30), ["knit", "pants", "shoes"], [knit, pants, shoes])).toBeNull();
  });
});

describe("calendar days", () => {
  it("are one apart on every day of the year, also when the clocks change", () => {
    // 25 hours on 31 October, 23 hours on 28 March.
    expect([0, 1].map((ahead) => localDay("Europe/Berlin", ahead, new Date("2027-10-31T00:30:00+02:00")))).toEqual(["2027-10-31", "2027-11-01"]);
    expect([0, 1].map((ahead) => localDay("Europe/Berlin", ahead, new Date("2027-03-27T23:30:00+01:00")))).toEqual(["2027-03-27", "2027-03-28"]);
    expect(localDay("not a zone", 1, new Date("2026-12-31T12:00:00Z"))).toBe("2027-01-01");
  });
  it("only count when they exist", () => {
    expect(["2026-12-31", "2028-02-29"].every(isIsoDay)).toBe(true);
    expect([null, 20261231, "", "today", "2026-2-3", "2026-02-30", "2026-13-01", "2026-12-31T00:00", "2026-12-31 "].some(isIsoDay)).toBe(false);
  });
  it("begin the week on Monday", () => {
    expect(["2026-12-28", "2027-01-03"].map(weekdayOf)).toEqual([0, 6]);
  });
});

it("keeps the rules of every single day", () => {
  const { week, looks } = plan([...SHIRTS, ...PAIRS_OF_TWO], [{}, {}]);
  for (const { day, search } of week) expect(checkLook(looks.get(day)!, { garments: new Map(search.garments.map((g) => [g.id, g])), restrictions: search.restrictions })).toEqual([]);
});
