import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveAiSettings } from "@/lib/ai/credentials";
import { suggestLooks, type RankedLook } from "@/lib/ai/tasks";
import { dayPlans, learnedPreferences, memories, profiles } from "@/lib/db/schema";
import { runAsUser, type Tx } from "@/lib/db/user-transaction";
import { completeLook, composeLooks } from "@/lib/server/ai-looks";
import type { Step } from "@/lib/server/live";
import { giveFeedback, planLook, rateItem } from "@/lib/server/day-commands";
import { acceptPreferences } from "@/lib/server/inspiration";
import { activeMemories } from "@/lib/server/memory";
import { clearStyle, saveAnswers } from "@/lib/server/style";
import { createTestItem, createTestUser } from "../support/users";

vi.mock("@/lib/ai/tasks", () => ({ suggestLooks: vi.fn(async () => []) }));

/** Everything the page hears, until the last line. */
async function heard<Part, Result>(steps: AsyncGenerator<Step<Part, Result>>) {
  const looks: Part[] = [];
  for await (const step of steps) if ("done" in step) return { looks, done: step.done }; else looks.push(step.look);
  throw new Error("no result");
}
const compose = (user: string, more = {}) => heard(composeLooks(user, { day: "today", waiveOuter: false, again: false, ...more }));

let a: string, b: string;
beforeEach(async () => { [a, b] = [await createTestUser(), await createTestUser()]; });
const as = <T>(user: string, work: (tx: Tx) => Promise<T>) => runAsUser(user, work);
const profile = async (user: string) => (await as(user, (tx) => tx.select().from(profiles)))[0];

describe("style profile", () => {
  it("merges answers of two devices, drops what was taken back and reaches nobody else", async () => {
    await as(a, (tx) => saveAnswers(tx, a, { genres: ["Punk"], height: 180, styles: { Punk: "main" } }, 3));
    await Promise.all([
      as(a, (tx) => saveAnswers(tx, a, { tone: "Locker" })),
      as(a, (tx) => saveAnswers(tx, a, { height: null, genres: [] })),
    ]);
    const mine = await profile(a);
    expect(mine.style).toEqual({ styles: { Punk: "main" }, tone: "Locker" });
    expect(mine).toMatchObject({ styleTags: ["punk"], onboardingStep: 3, onboarding: "open", shareBodyData: false });
    expect((await profile(b)).style).toEqual({});
  });
  it("is gone after deleting, without asking the questions again", async () => {
    await as(a, (tx) => saveAnswers(tx, a, { height: 180, shareBodyData: true, colors: { rot: "like" } }));
    await as(a, (tx) => clearStyle(tx, a));
    expect(await profile(a)).toMatchObject({ style: {}, favoriteColors: [], shareBodyData: false, onboarding: "done" });
  });
});

describe("agreed findings from pictures", () => {
  it("reach profile and memory once, and an invalid one changes nothing", async () => {
    const accept = (input: Parameters<typeof acceptPreferences>[2]) => as(a, (tx) => acceptPreferences(tx, a, input));
    await as(a, (tx) => saveAnswers(tx, a, { styles: { Punk: "main" } }));
    const input = { kind: "liked" as const, chosen: [{ feature: "styles", value: "Rock" }, { feature: "colors", value: "oliv" }], notes: ["Mag weite Hosen."] };
    expect(await accept(input)).toEqual({ ok: true });
    expect(await accept(input)).toEqual({ ok: true });
    expect(await profile(a)).toMatchObject({ style: { styles: { Punk: "main", Rock: "some" } }, favoriteColors: ["oliv"] });
    expect((await as(a, (tx) => tx.select().from(memories))).map((m) => m.text)).toEqual(["Mag weite Hosen."]);
    expect(await accept({ ...input, chosen: [{ feature: "silhouettes", value: "Erfunden" }], notes: ["Neu"] })).toMatchObject({ ok: false });
    expect(await as(a, (tx) => tx.$count(memories))).toBe(1);
    expect((await profile(b)).style).toEqual({});
  });
});

describe("memory", () => {
  it("gives a prompt only what is on, still valid and one's own", async () => {
    await as(a, (tx) => tx.insert(memories).values([
      { userId: a, text: "dauerhaft" }, { userId: a, text: "aus", muted: true }, { userId: a, text: "heute noch", validUntil: "2026-03-10" }, { userId: a, text: "vorbei", validUntil: "2026-03-09" },
    ]));
    await as(b, (tx) => tx.insert(memories).values({ userId: b, text: "fremd" }));
    expect((await as(a, (tx) => activeMemories(tx, "2026-03-10"))).sort()).toEqual(["dauerhaft", "heute noch"]);
  });
  it("cannot be read, changed or deleted by someone else", async () => {
    const [{ id }] = await as(a, (tx) => tx.insert(memories).values({ userId: a, text: "meins" }).returning());
    expect((await as(b, (tx) => tx.update(memories).set({ text: "x" }).where(eq(memories.id, id)))).rowCount).toBe(0);
    expect((await as(b, (tx) => tx.delete(memories).where(eq(memories.id, id)))).rowCount).toBe(0);
    expect(await as(b, (tx) => tx.select().from(memories))).toEqual([]);
  });
  it("learns nothing from feedback while learning is off", async () => {
    const itemIds = [await createTestItem(a), await createTestItem(a, { category: "pants", layer: null }), await createTestItem(a, { category: "shoes", layer: null })];
    const learned = () => as(a, (tx) => tx.select().from(learnedPreferences));
    const say = (reasons: Parameters<typeof giveFeedback>[2]["reasons"]) => as(a, (tx) => giveFeedback(tx, a, { itemIds, verdict: -1, reasons }));
    await as(a, (tx) => tx.update(profiles).set({ learningEnabled: false }));
    expect((await say(["too_formal"])).ok).toBe(true);
    expect(await learned()).toEqual([]);
    await as(a, (tx) => tx.update(profiles).set({ learningEnabled: true }));
    await say(["too_formal", "too_warm"]);
    expect(await learned()).toHaveLength(1);
  });
});

it("the looks of the AI take profile and memory along, and body data only while it is allowed", async () => {
  await as(a, (tx) => saveAiSettings(tx, a, { baseUrl: "https://ai.example.test/v1", visionModel: "", textModel: "t", imageModel: "", rerankEnabled: true, looksPhotos: false, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  await as(a, (tx) => saveAnswers(tx, a, { height: 181, styles: { Punk: "main" } }));
  await as(a, (tx) => tx.insert(memories).values([{ userId: a, text: "Keine Shorts" }, { userId: a, text: "pausiert", muted: true }]));
  const sent = async () => {
    await expect(compose(a)).rejects.toThrow("invalid_output");
    const { profile, remember } = vi.mocked(suggestLooks).mock.lastCall![1].brief;
    return { profile, remember };
  };
  const held = await sent();
  expect(held.remember).toEqual(["Keine Shorts"]);
  expect(JSON.stringify(held.profile)).toContain("Punk");
  expect(JSON.stringify(held)).not.toContain("181");
  await as(a, (tx) => saveAnswers(tx, a, { shareBodyData: true }));
  expect(JSON.stringify(await sent())).toContain("181 cm");
  await as(a, (tx) => saveAnswers(tx, a, { shareBodyData: false }));
  expect(JSON.stringify(await sent())).not.toContain("181");
});

it("a rated piece carries the opinion of the person to the AI, and asks for no pictures without permission", async () => {
  await as(a, (tx) => saveAiSettings(tx, a, { baseUrl: "https://ai.example.test/v1", visionModel: "v", textModel: "t", imageModel: "", rerankEnabled: true, looksPhotos: false, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  const [loved, plain] = [await createTestItem(a, { name: "Bandshirt", detail: "skull on the back" }), await createTestItem(a, { name: "Weißes Shirt" })];
  await as(a, (tx) => rateItem(tx, a, loved, 1));
  await expect(compose(a)).rejects.toThrow("invalid_output");
  const { brief, sheets } = vi.mocked(suggestLooks).mock.lastCall![1];
  const piece = (id: string) => brief.options.find((g) => g.id === id);
  expect(piece(loved)).toMatchObject({ opinion: "likes", detail: "skull on the back" });
  expect(piece(plain)).not.toHaveProperty("opinion");
  expect(brief.learned).toEqual([]);
  expect(sheets).toEqual([]);
});

describe("completing an outfit", () => {
  const withAi = (user: string) => as(user, (tx) => saveAiSettings(tx, user, { baseUrl: "https://ai.example.test/v1", visionModel: "", textModel: "t", imageModel: "", rerankEnabled: true, looksPhotos: false, productSearch: false, searchUsed: false, searchCountry: "DE" }));
  const closet = async (user: string) => ({
    shirt: await createTestItem(user), other: await createTestItem(user), pants: await createTestItem(user, { category: "pants", layer: null }), shoes: await createTestItem(user, { category: "shoes", layer: null }),
  });
  const ask = (user: string, itemIds: string[], more = {}) => heard(completeLook(user, { itemIds, shown: [], withoutAi: false, ...more })).then(({ done }) => done);

  it("offers the model only what still fits in, and drops an answer that leaves a piece out", async () => {
    const mine = await closet(a);
    await withAi(a);
    vi.mocked(suggestLooks).mockResolvedValueOnce([
      { look: [{ slot: "top", itemId: mine.shirt }, { slot: "bottom", itemId: mine.pants }, { slot: "shoes", itemId: mine.shoes }], title: "Gut", reason: "Darum." },
      { look: [{ slot: "top", itemId: mine.other }, { slot: "bottom", itemId: mine.pants }, { slot: "shoes", itemId: mine.shoes }], title: "Ohne Hemd", reason: "Falsch." },
    ]);
    const { looks, byAi } = await ask(a, [mine.shirt]);
    expect(byAi).toBe(true);
    expect(looks.map((l) => l.title)).toEqual(["Gut"]);
    const { brief, check } = vi.mocked(suggestLooks).mock.lastCall![1];
    expect(brief).toMatchObject({ completes: true, pinned: [mine.shirt] });
    expect(brief.options.map((g) => g.id).sort()).toEqual([mine.shirt, mine.pants, mine.shoes].sort());
    expect(check([{ slot: "bottom", itemId: mine.pants }, { slot: "shoes", itemId: mine.shoes }]).map((v) => v.kind)).toContain("pinned_missing");
  });
  it("answers from the rules without AI, asks nobody, and touches no piece of somebody else", async () => {
    const [mine, theirs] = [await closet(a), await closet(b)];
    vi.mocked(suggestLooks).mockClear();
    const { looks, byAi } = await ask(a, [mine.shirt]);
    expect(byAi).toBe(false);
    expect(looks[0].itemIds.sort()).toEqual([mine.shirt, mine.pants, mine.shoes].sort());
    await withAi(a);
    expect((await ask(a, [mine.shirt], { withoutAi: true })).looks).not.toEqual([]);
    expect(await ask(a, [theirs.shirt])).toEqual({ looks: [], byAi: false });
    expect(suggestLooks).not.toHaveBeenCalled();
  });
  it("becomes the look of the day with the piece it began with, and an old one gives way", async () => {
    const mine = await closet(a);
    const plan = async () => (await as(a, (tx) => tx.select().from(dayPlans)))[0];
    const look = [mine.shirt, mine.pants, mine.shoes];
    expect(await as(a, (tx) => planLook(tx, a, { itemIds: look, leadId: mine.shirt }))).toEqual({ ok: true });
    expect(await plan()).toMatchObject({ pinnedItemId: mine.shirt, currentLook: look });
    // Chosen from the saved outfits, without a piece it is about.
    expect(await as(a, (tx) => planLook(tx, a, { itemIds: [mine.other, mine.pants, mine.shoes], leadId: null }))).toEqual({ ok: true });
    expect(await plan()).toMatchObject({ pinnedItemId: null, currentLook: [mine.other, mine.pants, mine.shoes] });
    expect(await as(a, (tx) => planLook(tx, a, { itemIds: [mine.shirt, mine.pants], leadId: mine.shirt }))).toMatchObject({ ok: false });
    expect(await as(b, (tx) => planLook(tx, b, { itemIds: look, leadId: mine.shirt }))).toMatchObject({ ok: false });
    expect((await plan()).pinnedItemId).toBeNull();
  });
});

describe("looks of the day that arrive one by one", () => {
  const start = async (user: string) => {
    await as(user, (tx) => saveAiSettings(tx, user, { baseUrl: "https://ai.example.test/v1", visionModel: "", textModel: "t", imageModel: "", rerankEnabled: true, looksPhotos: false, productSearch: false, searchUsed: false, searchCountry: "DE" }));
    const looks: RankedLook[] = [];
    for (const title of ["Eins", "Zwei"]) {
      const [top, bottom, shoes] = [await createTestItem(user), await createTestItem(user, { category: "pants", layer: null }), await createTestItem(user, { category: "shoes", layer: null })];
      looks.push({ look: [{ slot: "top" as const, itemId: top }, { slot: "bottom" as const, itemId: bottom }, { slot: "shoes" as const, itemId: shoes }], title, reason: "Darum." });
    }
    const gate = Promise.withResolvers<void>();
    vi.mocked(suggestLooks).mockClear();
    vi.mocked(suggestLooks).mockImplementationOnce(async (_user, { onLook }) => {
      onLook!(looks[0]);
      await gate.promise;
      onLook!(looks[1]);
      return looks;
    });
    return { looks, finish: gate.resolve };
  };
  const plan = async () => (await as(a, (tx) => tx.select().from(dayPlans)))[0];

  it("reach every open page from the first one on, are paid once, and are kept when a page closes", async () => {
    const { finish } = await start(a);
    const pages = [1, 2].map(() => composeLooks(a, { day: "today", waiveOuter: false, again: false }));
    const first = await Promise.all(pages.map((page) => page.next()));
    expect(first.map(({ value }) => "look" in value && value.look.title)).toEqual(["Eins", "Eins"]);
    await pages[0].return(undefined);
    finish();
    const { looks, done } = await heard(pages[1]);
    expect(looks.map((l) => l.title)).toEqual(["Zwei"]);
    expect(done.looks.map((l) => l.title)).toEqual(["Eins", "Zwei"]);
    expect(suggestLooks).toHaveBeenCalledTimes(1);
    expect((await plan()).aiLooks).toHaveLength(2);
  });
  it("leave a look alone that the person chose in the meantime", async () => {
    const { looks, finish } = await start(a);
    const page = composeLooks(a, { day: "today", waiveOuter: false, again: false });
    await page.next();
    const mine = looks[0].look.map((w) => w.itemId);
    await as(a, (tx) => planLook(tx, a, { itemIds: mine, leadId: null }));
    finish();
    const { done } = await heard(page);
    expect((await plan()).currentLook).toEqual(mine);
    expect(done.looks[0]).toMatchObject({ role: "current", title: "Eins" });
  });
});
