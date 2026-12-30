import { beforeEach, describe, expect, it } from "vitest";
import { saveAiSettings } from "@/lib/ai/credentials";
import { dailyExclusions, dayPlans, forecasts, items, profiles, wearLog } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { addDays, weekdayOf, type IsoDay, type OccasionId } from "@/lib/domain/day";
import { changePlan, swapPiece, wearLook } from "@/lib/server/day-commands";
import { loadDayContext } from "@/lib/server/day-context";
import { buildDayView } from "@/lib/server/day-view";
import { deleteItem, setAvailability } from "@/lib/server/items";
import { localDay } from "@/lib/server/profile";
import { clearDay, followUsual, loadWeekPage, planOpenDays, saveUsualWeek, setPurpose, swapDays, type WeekView } from "@/lib/server/week";
import { createTestItem, createTestUser } from "../support/users";

let user: string, tops: string[], shoes: string[];
const as = <T>(work: (tx: Tx) => Promise<T>, who = user) => runAsUser(who, work);
const TODAY = localDay("Europe/Berlin");
const day = (ahead: number) => addDays(TODAY, ahead) as IsoDay;
const plan = (again = false) => as((tx) => planOpenDays(tx, user, again));
const rows = async () => (await as((tx) => tx.select().from(dayPlans))).sort((a, b) => a.day.localeCompare(b.day));
const ids = (view: WeekView) => view.days.map((d) => d.pieces.map((p) => p.id).sort());
const states = (view: WeekView) => view.days.map((d) => d.state).join(" ");
const topsOf = (view: WeekView) => ids(view).map((day) => day.find((id) => tops.includes(id)));
const all = (state: string) => Array(7).fill(state).join(" ");
const no = { ok: false };

async function wardrobe(count = 8) {
  user = await createTestUser();
  const add = async (n: number, values: Parameters<typeof createTestItem>[1]) => Promise.all(Array.from({ length: n }, () => createTestItem(user, values)));
  tops = await add(count, { category: "top", layer: "base" });
  await add(2, { category: "pants", layer: null });
  shoes = await add(2, { category: "shoes", layer: null });
}
beforeEach(() => wardrobe());

describe("planning the week", () => {
  it("only happens on request, fills every day differently and changes nothing the second time", async () => {
    const opened = await loadWeekPage(user);
    expect([states(opened), await rows()]).toEqual([all("open"), []]);
    const first = await plan();
    expect(first).toMatchObject({ ok: true, text: "7 days are planned." });
    expect(states(first.view)).toBe(all("planned"));
    expect(new Set(topsOf(first.view)).size).toBe(7);
    expect(first.view.days.map((d) => d.repeats)).toEqual(Array(7).fill(null));
    const second = await plan();
    expect(second.ok).toBe(true);
    expect(ids(second.view)).toEqual(ids(first.view));
    // Planning chooses no occasion for the person: a changed usual one still counts.
    expect((await rows()).map((r) => r.occasion)).toEqual(Array(7).fill(null));
  });

  it("keeps what the person chose and finds something else for the rest", async () => {
    const before = await plan();
    const [, second] = ids(before.view);
    const other = shoes.find((id) => !second.includes(id))!, out = shoes.find((id) => second.includes(id))!;
    expect((await as((tx) => swapPiece(tx, user, { choice: day(1), itemIds: second, outId: out, notToday: false, acceptMore: false }))).ok).toBe(true);
    const after = await plan(true);
    expect(states(after.view)).toBe("planned fixed planned planned planned planned planned");
    expect(ids(after.view)[1]).toContain(other);
    expect(ids(after.view)[1].filter((id) => tops.includes(id))).toEqual(second.filter((id) => tops.includes(id)));
    ids(after.view).forEach((look, i) => { if (i !== 1) expect(look).not.toEqual(ids(before.view)[i]); });
    expect(new Set(topsOf(after.view)).size).toBe(7);
  });

  it("says so when the wardrobe is too small and when nothing can be worn", async () => {
    await wardrobe(3);
    const { view } = await plan();
    expect(states(view)).toBe(all("planned"));
    expect(new Set(ids(view).map(String)).size).toBe(7);
    expect(view.days.filter((d) => d.repeats)).toHaveLength(4);
    expect(view.days.find((d) => d.repeats)!.repeats).toMatch(/^The same top as on \w+day$/);
    await as(async (tx) => { for (const id of shoes) await setAvailability(tx, id, "lent"); });
    const without = await plan(true);
    expect(without).toMatchObject({ ok: false, text: expect.stringContaining("No complete look for") });
    expect(await rows().then((all) => all.map((r) => r.plannedLook))).toEqual(Array(7).fill(null));
  });

  it("notices what went into the laundry or was deleted, and only replaces those days", async () => {
    const before = (await plan()).view;
    const [washed, gone] = [topsOf(before)[2]!, topsOf(before)[4]!];
    await as((tx) => setAvailability(tx, washed, "laundry"));
    await as((tx) => deleteItem(tx, gone));
    const seen = await loadWeekPage(user);
    expect(states(seen)).toBe("planned planned planned planned open planned planned");
    expect(seen.days[2].problem).toMatch(/laundry/i);
    const after = await plan();
    expect(after.text).toBe("2 days are planned.");
    expect(ids(after.view).flat()).not.toContain(washed);
    expect(after.view.days.every((d) => d.problem === null)).toBe(true);
    for (const i of [0, 1, 3, 5, 6]) expect(ids(after.view)[i]).toEqual(ids(before)[i]);
  });

  it("lets two devices change the week one after the other", async () => {
    const both = await Promise.all([plan(), plan()]);
    expect(ids(both[0].view)).toEqual(ids(both[1].view));
    // Each swap sees the one before it, so an even number of them ends where it began.
    const swaps = await Promise.all(Array.from({ length: 6 }, () => as((tx) => swapDays(tx, user, day(1), day(4)))));
    expect(swaps.every((s) => s.ok)).toBe(true);
    expect(ids(await loadWeekPage(user))).toEqual(ids(both[0].view));
  });

  it("reaches nobody else", async () => {
    const mine = user;
    await plan();
    const saved = await rows();
    await wardrobe();
    expect(states(await loadWeekPage(user))).toBe(all("open"));
    await plan(true);
    expect(await as((tx) => tx.select().from(dayPlans), mine).then((r) => r.sort((a, b) => a.day.localeCompare(b.day)))).toEqual(saved);
    expect(ids((await plan()).view).flat().some((id) => saved.some((r) => r.plannedLook?.includes(id)))).toBe(false);
  });
});

describe("the planned look on the page of its day", () => {
  it("comes first, stays the same after every reload, and only becomes a choice by the person", async () => {
    const { view } = await plan();
    const open = async () => as(async (tx) => buildDayView(tx, await loadDayContext(tx, user, day(3))));
    const [first, second] = [await open(), await open()];
    expect(first.looks[0]).toMatchObject({ role: "planned" });
    expect(first.looks[0].pieces.map((p) => p.id).sort()).toEqual(ids(view)[3]);
    expect(second.looks[0]).toEqual(first.looks[0]);
    await as((tx) => wearLook(tx, user, { choice: "today", itemIds: ids(view)[0] }));
    const after = await loadWeekPage(user);
    expect(states(after)).toBe("worn planned planned planned planned planned planned");
  });

  it("goes when the person pins a piece there, and the other days only follow on request", async () => {
    const pinned = topsOf((await plan()).view)[5]!;
    await as((tx) => changePlan(tx, user, day(2), { pinnedItemId: pinned }));
    expect(states(await loadWeekPage(user))).toBe("planned planned open planned planned planned planned");
    const filled = (await plan()).view;
    expect([2, 5].map((i) => topsOf(filled)[i])).toEqual([pinned, pinned]);
    expect(filled.days[5].repeats).toMatch(/^The same top as on/);
    const anew = (await plan(true)).view;
    expect(topsOf(anew)[2]).toBe(pinned);
    expect(new Set(topsOf(anew)).size).toBe(7);
  });
});

describe("changing days", () => {
  it("swaps the looks, and leaves occasion and note with the date", async () => {
    await as((tx) => changePlan(tx, user, day(1), { occasion: "client", note: "Meeting" }));
    const before = (await plan()).view;
    const { ok, view, text } = await as((tx) => swapDays(tx, user, day(1), day(4)));
    expect(ok).toBe(true);
    expect(text).toMatch(/^\w+day and \w+day have changed places\.$/);
    expect([ids(view)[1], ids(view)[4]]).toEqual([ids(before)[4], ids(before)[1]]);
    expect(states(view)).toBe("planned fixed planned planned fixed planned planned");
    expect(view.days.map((d) => d.occasion)).toEqual(before.days.map((d) => d.occasion));
    expect((await rows())[1]).toMatchObject({ occasion: "client", note: "Meeting" });
    // Both are the choice of the person now, so planning anew leaves them alone.
    const again = (await plan(true)).view;
    expect([ids(again)[1], ids(again)[4]]).toEqual([ids(view)[1], ids(view)[4]]);
  });

  it("moves a look with its pinned piece to an empty day", async () => {
    await as((tx) => changePlan(tx, user, day(0), { pinnedItemId: tops[0] }));
    await plan();
    await as((tx) => clearDay(tx, user, day(5)));
    const { ok, view } = await as((tx) => swapDays(tx, user, day(0), day(5)));
    expect(ok).toBe(true);
    expect(states(view)).toBe("open planned planned planned planned fixed planned");
    expect((await rows()).map((r) => r.pinnedItemId)).toEqual([null, null, null, null, null, tops[0], null]);
  });

  it("refuses to touch what was worn, what is gone and days outside of the week", async () => {
    const { view } = await plan();
    await as((tx) => wearLook(tx, user, { choice: "today", itemIds: ids(view)[0] }));
    const before = await rows();
    const refused = [
      await as((tx) => swapDays(tx, user, day(0), day(1))), await as((tx) => swapDays(tx, user, day(1), day(1))),
      await as((tx) => swapDays(tx, user, day(1), day(7))), await as((tx) => swapDays(tx, user, day(-1), day(1))),
      await as((tx) => clearDay(tx, user, day(0))), await as((tx) => clearDay(tx, user, day(-1))), await as((tx) => setPurpose(tx, user, day(9), { occasion: "sport", note: "" })),
    ];
    for (const answer of refused) { expect(answer).toMatchObject(no); expect(answer.text).toBeTruthy(); }
    expect(await rows()).toEqual(before);
    expect(await as((tx) => tx.$count(wearLog))).toBe(1);
  });

  it("refuses a look on a day that rules out one of its pieces, with the reason", async () => {
    const { view } = await plan();
    const top = topsOf(view)[1]!;
    await as((tx) => tx.insert(dailyExclusions).values({ userId: user, day: day(2), itemId: top }));
    const before = await rows();
    const answer = await as((tx) => swapDays(tx, user, day(1), day(2)));
    expect(answer).toMatchObject(no);
    expect(answer.text).toMatch(/That is why the look does not go to \w+day\.$/);
    expect(await rows()).toEqual(before);
  });

  it("empties a day but keeps its occasion, and fills it again", async () => {
    await plan();
    await as((tx) => setPurpose(tx, user, day(3), { occasion: "celebration", note: "" }));
    const cleared = await as((tx) => clearDay(tx, user, day(3)));
    expect(cleared.view.days[3]).toMatchObject({ state: "open", occasion: "celebration", pieces: [] });
    expect((await plan()).view.days[3]).toMatchObject({ state: "planned", occasion: "celebration" });
  });
});

describe("occasions", () => {
  it("finds a planned look anew, but leaves a chosen one", async () => {
    const best = await createTestItem(user, { category: "top", layer: "base", formality: 5 });
    await plan();
    const planned = await as((tx) => setPurpose(tx, user, day(6), { occasion: "celebration", note: "" }));
    expect(planned.view.days[6]).toMatchObject({ state: "planned", occasion: "celebration" });
    expect(planned.text).toMatch(/chosen anew/);
    expect(ids(planned.view)[6]).toContain(best);
    const [a, b] = [ids(planned.view)[0], ids(planned.view)[1]];
    await as((tx) => swapDays(tx, user, day(0), day(1)));
    const fixed = await as((tx) => setPurpose(tx, user, day(0), { occasion: "sport", note: "" }));
    expect(fixed.view.days[0]).toMatchObject({ state: "fixed", occasion: "sport" });
    expect([ids(fixed.view)[0], ids(fixed.view)[1]]).toEqual([b, a]);
  });

  it("take own words for a day, which change no look and no usual occasion", async () => {
    const { view } = await plan();
    const say = (ahead: number, note: string) => as((tx) => setPurpose(tx, user, day(ahead), { occasion: view.days[ahead].occasion, note }));
    const saved = await say(4, "Dinner at Anna's");
    expect(saved).toMatchObject({ ok: true, text: expect.stringMatching(/^The note for \w+day is saved\.$/) });
    expect(ids(saved.view)).toEqual(ids(view));
    expect(saved.view.days.map((d) => d.note)).toEqual(["", "", "", "", "Dinner at Anna's", "", ""]);
    expect((await say(3, "")).text).toBeNull();
    // The day keeps following the usual week, and the words stay with the date.
    await as((tx) => saveUsualWeek(tx, user, Array(7).fill("work")));
    const swapped = await as((tx) => swapDays(tx, user, day(4), day(5)));
    expect(swapped.view.days[4]).toMatchObject({ occasion: "work", note: "Dinner at Anna's" });
    expect((await as((tx) => loadDayContext(tx, user, day(4)))).plan.note).toBe("Dinner at Anna's");
    const both = await as((tx) => setPurpose(tx, user, day(6), { occasion: "sport", note: "Climbing hall" }));
    expect(both.view.days[6]).toMatchObject({ state: "planned", occasion: "sport", note: "Climbing hall" });
    expect(both.text).toMatch(/chosen anew\. The note for \w+day is saved\.$/);
    const gone = await as((tx) => setPurpose(tx, user, day(6), { occasion: "sport", note: "" }));
    expect(gone).toMatchObject({ text: expect.stringMatching(/^The note for \w+day is gone\.$/), view: { days: expect.arrayContaining([expect.objectContaining({ day: day(6), note: "" })]) } });
  });

  it("say that the AI follows own words the next time it plans, where it is in charge", async () => {
    const settings = { baseUrl: "https://ai.example.test/v1", visionModel: "v", textModel: "t", imageModel: "", rerankEnabled: true, looksPhotos: false, productSearch: false, searchUsed: false, searchCountry: "DE" };
    await as((tx) => saveAiSettings(tx, user, { ...settings, apiKey: "sk-test" }));
    const { view } = await plan();
    const say = async (ahead: number, note: string) => (await as((tx) => setPurpose(tx, user, day(ahead), { occasion: view.days[ahead].occasion, note }))).text;
    expect(await say(1, "Dinner")).toMatch(/is saved\. The AI follows it/);
    expect(await say(1, "")).toMatch(/is gone\.$/);
    // The person has decided on this look, so the AI does not plan the day any more.
    await as((tx) => swapDays(tx, user, day(2), day(3)));
    expect(await say(2, "Dinner")).toMatch(/is saved\.$/);
  });

  it("follow the usual week, except where the person decided something else", async () => {
    await plan();
    await as((tx) => setPurpose(tx, user, day(1), { occasion: "culture", note: "" }));
    await as((tx) => swapDays(tx, user, day(2), day(3)));
    const chosen = ids(await loadWeekPage(user));
    const usual: OccasionId[] = ["work", "work", "client", "client", "sport", "celebration", "work"];
    const { view, text } = await as((tx) => saveUsualWeek(tx, user, usual));
    expect(text).toBe("Your usual week is saved.");
    expect(view).toMatchObject({ hasUsual: true, usual });
    const expected = view.days.map((d) => usual[weekdayOf(d.day)]);
    // Days 2 and 3 have a look the person moved there, so they keep the occasion that look was chosen for.
    view.days.forEach((d, i) => expect(d.occasion, d.day).toBe(i === 1 ? "culture" : i === 2 || i === 3 ? "casual" : expected[i]));
    expect([ids(view)[2], ids(view)[3]]).toEqual([chosen[2], chosen[3]]);
    expect(states(view)).toBe("planned planned fixed fixed planned planned planned");
    const none = await as((tx) => saveUsualWeek(tx, user, []));
    expect(none.view.days.map((d) => d.occasion)).toEqual(["casual", "culture", ...Array(5).fill("casual")]);
    await as((tx) => followUsual(tx, user, { defaultOccasion: "work" }));
    expect((await loadWeekPage(user)).days.map((d) => d.occasion)).toEqual(["work", "culture", "casual", "casual", "work", "work", "work"]);
  });

  it("stay on the days a person already had before there was a usual week", async () => {
    await as((tx) => tx.insert(dayPlans).values({ userId: user, day: day(1), occasion: "client" }));
    const { view } = await as((tx) => saveUsualWeek(tx, user, Array(7).fill("sport")));
    expect(view.days.map((d) => d.occasion)).toEqual(["sport", "client", ...Array(5).fill("sport")]);
  });
});

describe("the weather of a later day", () => {
  /** A stored forecast that is still fresh, so that no request leaves the test. */
  const forecast = (feels: number) => as(async (tx) => {
    await tx.update(profiles).set({ latitude: 52.52, longitude: 13.41, locationName: "Berlin", timezone: "Europe/Berlin" });
    const hours = Array.from({ length: 9 * 24 }, (_, i) => ({
      time: `${addDays(TODAY, Math.floor(i / 24))}T${String(i % 24).padStart(2, "0")}:00`, temperature: feels, apparent: feels, precipitation: 0, precipitationProbability: 0, wind: 5,
    }));
    const values = { latitude: 52.52, longitude: 13.41, data: { timezone: "Europe/Berlin", hours }, fetchedAt: new Date() };
    await tx.insert(forecasts).values({ userId: user, ...values }).onConflictDoUpdate({ target: forecasts.userId, set: values });
  });

  it("never changes a planned look, but says when it no longer suits", async () => {
    await as((tx) => tx.update(items).set({ warmth: 2 }));
    const coat = await createTestItem(user, { category: "outerwear", layer: null, warmth: 5 });
    await forecast(24);
    const before = (await plan()).view;
    expect(before.days[0].weatherLine).toBeTruthy();
    expect(before.days.map((d) => d.mayChange)).toEqual([false, false, false, false, false, true, true]);
    expect(before.days.some((d) => d.problem)).toBe(false);
    await forecast(-5);
    const after = await loadWeekPage(user);
    expect(ids(after)).toEqual(ids(before));
    expect(after.days.filter((d) => d.problem?.includes("cold")).length).toBe(ids(before).filter((look) => !look.includes(coat)).length);
    const anew = (await plan(true)).view;
    expect(ids(anew).every((look) => look.includes(coat))).toBe(true);
    expect(anew.days.some((d) => d.problem)).toBe(false);
  });
});
