// Server Actions are public endpoints: anybody can call them with any argument. Each one runs here without a session and as another person.
import { randomUUID } from "node:crypto";
import { readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { chatMessages, learnedPreferences, memories, outfitRatings, productSearches, profiles, sightings } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import type { IsoDay } from "@/lib/domain/day";
import { env } from "@/lib/env";
import { getProfile, localDay } from "@/lib/server/profile";
import { startMockWeather } from "../support/mock-weather";
import { asAdmin, createTestItem } from "../support/users";

const mail = vi.hoisted(() => {
  process.env.SMTP_URL = "smtp://mail.test";
  process.env.MAIL_FROM = "app@mail.test";
  return { send: vi.fn() };
});
vi.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: mail.send }) }));
vi.mock("next/headers", async () => (await import("../support/request")).nextHeaders);
const { invitation, mediaOf, member, PASSWORD, photo, signIn, upload } = await import("../support/http");
const { current } = await import("../support/request");
const account = await import("@/app/actions/account");
const chat = await import("@/app/actions/chat");
const day = await import("@/app/actions/day");
const products = await import("@/app/actions/products");
const rating = await import("@/app/actions/rating");
const settings = await import("@/app/actions/settings");
const style = await import("@/app/actions/style");
const events = await import("@/app/actions/events");
const trips = await import("@/app/actions/trips");
const wardrobe = await import("@/app/actions/wardrobe");
const week = await import("@/app/actions/week");

type Person = Awaited<ReturnType<typeof member>>;
let a: Person, b: Person, operator: Person;
const visit = (who?: { cookie: string }, ip: string = randomUUID()) => { current.headers = new Headers({ cookie: who?.cookie ?? "", "x-forwarded-for": ip, "accept-language": "de" }); current.jar.clear(); };
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.set(name, value);
  return data;
}
/** Next.js redirects by throwing. */
const redirected = (to: string) => ({ digest: expect.stringContaining(`;${to};`) });

/** Things of person A that person B tries to reach. */
const of = { top: "", pants: "", shoes: "", photo: "", wear: "", outfit: "", memory: "", message: "", sighting: "", search: "", rating: "", invitation: "", trip: "", entry: "" };
const look = () => [of.top, of.pants, of.shoes];
const edit = (more: object = {}) => ({
  name: "Neu", category: "top" as const, layer: "base" as const, subcategory: null, colorName: null, colorHex: null, pattern: null, material: null, warmth: null, formality: null, waterproof: null, length: null,
  secondaryColors: [], printColors: [], fit: null, notes: null, seasons: [], styleTags: [], detail: null, lettering: null, brand: null, size: null, shopUrl: null, priceCents: null, neverWear: false, ...more,
});
const profile = (more: object = {}) => ({ neverTerms: ["Neon"], commute: "bike" as const, defaultOccasion: "work", storeRatingPhotos: false, place: { name: "Berlin", latitude: 52.52, longitude: 13.41 }, ...more });
const ai = (more: object = {}) => ({ baseUrl: "https://ai.example/v1", visionModel: "v", textModel: "t", imageModel: "", rerankEnabled: true, looksPhotos: false, productSearch: true, searchUsed: false, searchCountry: "DE" as const, apiKey: "words-instead-of-a-key", ...more });

const inDays = (ahead: number) => localDay("Europe/Berlin", ahead);
const trip = (more: object = {}) => ({ place: { name: "Lissabon", latitude: 38.72, longitude: -9.13 }, firstDay: inDays(40), lastDay: inDays(42), bag: "cabin" as const, washes: false, occasion: "casual" as const, ...more });

const event = (more: object = {}) => ({ event: "Fremd", day: inDays(60), occasion: "celebration" as const, eveningOccasion: null, note: "", ...more });

/** One valid call of every action that needs a session, aimed at the things of A. A new action without an entry fails the first test. */
const CALLS: Record<string, () => Promise<unknown>> = {
  clearChatAction: () => chat.clearChatAction(),
  setBrandAction: () => chat.setBrandAction(of.top, "Fremd"),
  declineBrandAction: () => chat.declineBrandAction(of.message),
  rateAnswerAction: () => chat.rateAnswerAction({ about: "message", id: of.message, verdict: -1, reasons: [], note: "fremd" }),
  loadDayAction: () => day.loadDayAction("today"),
  changePlanAction: () => day.changePlanAction("today", { occasion: "work", pinnedItemId: of.top }),
  swapAction: () => day.swapAction({ choice: "today", itemIds: look(), outId: of.top, notToday: true, acceptMore: true }),
  undoSwapAction: () => day.undoSwapAction({ choice: "today", itemIds: look(), releaseId: of.top }),
  planLookAction: () => day.planLookAction(look(), of.top),
  wearAction: () => day.wearAction(look()),
  undoWearAction: () => day.undoWearAction(of.wear),
  saveOutfitAction: () => day.saveOutfitAction(look(), "Fremd", "manual"),
  unsaveOutfitAction: () => day.unsaveOutfitAction(of.outfit),
  feedbackAction: () => day.feedbackAction(look(), -1, [], "fremd"),
  rateItemAction: () => day.rateItemAction(of.top, -1),
  answerFitAction: () => day.answerFitAction(of.top, of.shoes, false),
  releaseItemAction: () => day.releaseItemAction("today", of.pants),
  refreshWeatherAction: () => day.refreshWeatherAction(),
  rejectProductsAction: () => products.rejectProductsAction(of.search),
  recordWornAction: () => rating.recordWornAction({ ratingId: of.rating, day: "2026-01-02", itemIds: [of.top] }),
  decideAction: () => rating.decideAction({ ratingId: of.rating, index: 0, decision: "never", itemId: of.top }),
  forgetIgnoredAction: () => rating.forgetIgnoredAction(of.sighting),
  saveProfileAction: () => settings.saveProfileAction(profile()),
  applyAppearanceAction: () => settings.applyAppearanceAction("blush", "light"),
  saveFormatsAction: () => settings.saveFormatsAction({ region: "US" }),
  saveAiAction: () => settings.saveAiAction(ai()),
  deleteAiAction: () => settings.deleteAiAction(),
  listModelsAction: () => settings.listModelsAction("key"),
  testAiAction: () => settings.testAiAction("key"),
  chooseAiAccessAction: () => settings.chooseAiAccessAction("chatgpt"),
  connectOpenRouterAction: () => settings.connectOpenRouterAction("foreign"),
  connectChatGptAction: () => settings.connectChatGptAction("http://127.0.0.1:14551/auth/callback?code=foreign&state=foreign"),
  saveChatGptAction: () => settings.saveChatGptAction({ visionModel: "foreign", textModel: "foreign", rerankEnabled: false, looksPhotos: true, productSearch: false, searchUsed: true, searchCountry: "US" }),
  disconnectChatGptAction: () => settings.disconnectChatGptAction(),
  createInvitationAction: () => settings.createInvitationAction("fremd"),
  revokeInvitationAction: () => settings.revokeInvitationAction(of.invitation),
  deleteAccountAction: () => settings.deleteAccountAction("not the password"),
  saveAnswersAction: () => style.saveAnswersAction({}, 1),
  closeOnboardingAction: () => style.closeOnboardingAction("done"),
  acceptPreferencesAction: () => style.acceptPreferencesAction({ kind: "worn", chosen: [], notes: ["Mag Cord."] }),
  clearStyleAction: () => style.clearStyleAction(),
  saveMemoryAction: () => style.saveMemoryAction({ id: of.memory, text: "Fremd", validUntil: null }),
  changeMemoryAction: () => style.changeMemoryAction(of.memory, "delete"),
  changeLearnedAction: () => style.changeLearnedAction("color:blau", "delete"),
  setLearningAction: () => style.setLearningAction(false),
  resetMemoryAction: () => style.resetMemoryAction(),
  loadWardrobeAction: () => wardrobe.loadWardrobeAction(),
  updateItemAction: () => wardrobe.updateItemAction(of.top, edit()),
  setAvailabilityAction: () => wardrobe.setAvailabilityAction(of.top, "lent"),
  deleteItemAction: () => wardrobe.deleteItemAction(of.top),
  analyzeItemAction: () => wardrobe.analyzeItemAction(of.photo),
  setCropAction: () => wardrobe.setCropAction(of.top, { x: 0, y: 0, width: 0.5, height: 0.5 }),
  removeCutoutAction: () => wardrobe.removeCutoutAction(of.photo),
  wearHistoryAction: () => wardrobe.wearHistoryAction(of.top),
  planWeekAction: () => week.planWeekAction(true),
  swapDaysAction: () => week.swapDaysAction(inDays(0), inDays(1)),
  clearDayAction: () => week.clearDayAction(inDays(0)),
  setPurposeAction: () => week.setPurposeAction(inDays(0), { occasion: "client", note: "" }),
  saveUsualWeekAction: () => week.saveUsualWeekAction(Array(7).fill("client")),
  createTripAction: () => trips.createTripAction(trip({ place: { name: "Fremd", latitude: 1, longitude: 1 } })),
  updateTripAction: () => trips.updateTripAction(of.trip, trip({ bag: "backpack" })),
  deleteTripAction: () => trips.deleteTripAction(of.trip),
  planTripAction: () => trips.planTripAction(of.trip, true),
  keepBagAction: () => trips.keepBagAction(of.trip),
  changeEntryAction: () => trips.changeEntryAction(of.trip, of.entry, { packed: true, count: 9 }),
  addOwnEntryAction: () => trips.addOwnEntryAction(of.trip, { label: "Fremd", count: 1 }),
  addPiecesAction: () => trips.addPiecesAction(of.trip, [of.top]),
  removeEntryAction: () => trips.removeEntryAction(of.trip, of.entry),
  closetForTripAction: () => trips.closetForTripAction(of.trip),
  createEventAction: () => events.createEventAction(event(), look()),
  updateEventAction: () => events.updateEventAction(inDays(50), event({ day: inDays(51) })),
  reserveLookAction: () => events.reserveLookAction(inDays(50), look()),
  deleteEventAction: () => events.deleteEventAction(inDays(50)),
};
/** These work before the sign-in, or end sessions through Better Auth. Tested one by one below. */
const ACCOUNT = ["setLocaleAction", "setupAction", "joinAction", "signInAction", "requestResetAction", "resetAction", "changePasswordAction", "signOutAction", "signOutOthersAction"];

/** Every row of one person in every table that has an owner. */
const everything = (userId: string) => asAdmin(async (c) => {
  const { rows } = await c.query("SELECT table_name AS t FROM information_schema.columns WHERE table_schema = 'app' AND column_name = 'user_id' ORDER BY 1");
  const all: Record<string, string[]> = {};
  for (const { t } of rows) all[t] = (await c.query(`SELECT row_to_json(x)::text AS r FROM app.${t} x WHERE user_id = $1 ORDER BY 1`, [userId])).rows.map((r) => r.r);
  return all;
});
const one = (text: string, values: unknown[] = []) => asAdmin(async (c) => (await c.query(text, values)).rows[0]);

const NOBODY = "http://127.0.0.1:1";
beforeAll(async () => {
  env().weatherUrl = env().weatherArchiveUrl = env().geocodingUrl = NOBODY; // until a test starts a weather service
  mail.send.mockResolvedValue({});
  [a, b, operator] = [await member("a"), await member("b"), await member("operator")];
  await asAdmin((c) => c.query(`UPDATE auth."user" SET role = 'operator' WHERE id = $1`, [operator.id]));
  for (const who of [a, b]) await runAsUser(who.id, (tx) => getProfile(tx, who.id, "de"));
  of.top = await createTestItem(a.id, { name: "Hemd von A", colorName: "blau" });
  of.pants = await createTestItem(a.id, { category: "pants", layer: null });
  of.shoes = await createTestItem(a.id, { category: "shoes", layer: null });
  of.photo = (await (await upload(a.cookie, await photo())).json()).itemId;
  await runAsUser(a.id, async (tx) => {
    const own = { userId: a.id };
    [{ id: of.memory }] = await tx.insert(memories).values({ ...own, text: "Trägt nie Neon." }).returning({ id: memories.id });
    [{ id: of.message }] = await tx.insert(chatMessages).values({ ...own, requestKey: randomUUID(), role: "noise", text: "Antwort für A" }).returning({ id: chatMessages.id });
    [{ id: of.sighting }] = await tx.insert(sightings).values({ ...own, itemId: null, verdict: "ignore", facts: {} as never }).returning({ id: sightings.id });
    [{ id: of.search }] = await tx.insert(productSearches).values({ ...own, query: "Hemd", options: "DE", candidates: [] }).returning({ id: productSearches.id });
    [{ id: of.rating }] = await tx.insert(outfitRatings).values({ ...own, requestKey: randomUUID(), occasion: "casual", status: "done", providerHost: "ai.example", model: "v", result: { detections: [] } as never }).returning({ id: outfitRatings.id });
    await tx.insert(learnedPreferences).values({ ...own, key: "color:blau", weight: 0.2 });
  });
  visit(a);
  of.wear = ((await day.wearAction(look())) as { wearId: string }).wearId;
  of.outfit = ((await day.saveOutfitAction(look(), "Look von A", "manual")) as { outfitId: string }).outfitId;
  of.trip = ((await trips.createTripAction(trip())) as { id: string }).id;
  of.entry = (await one("SELECT id FROM app.trip_items WHERE trip_id = $1 AND label = 'Socken'", [of.trip])).id;
  await events.createEventAction(event({ event: "Hochzeit von A", day: inDays(50) }), look());
  await settings.saveAiAction(ai());
  await invitation();
  of.invitation = (await one("SELECT id FROM auth.invitation WHERE used_at IS NULL ORDER BY created_at DESC LIMIT 1")).id;
  for (const [name, id] of Object.entries(of)) expect(id, name).toMatch(/^[0-9a-f-]{36}$/);
});
beforeEach(() => { mail.send.mockClear(); });

describe("every action", () => {
  it("is known to this file", async () => {
    const found: string[] = [];
    for (const file of readdirSync("app/actions")) found.push(...Object.keys(await import(/* @vite-ignore */ path.resolve("app/actions", file))));
    expect(found.sort()).toEqual([...Object.keys(CALLS), ...ACCOUNT].sort());
  });

  it("refuses visitors without a session", async () => {
    const before = await everything(a.id);
    for (const [name, run] of Object.entries(CALLS)) {
      visit();
      await expect(run(), name).rejects.toMatchObject({ name: "NotSignedInError" });
    }
    expect(await everything(a.id)).toEqual(before);
  });

  it("changes and tells nothing of another person, whatever ids it gets", async () => {
    const before = await everything(a.id);
    expect(before.items).toHaveLength(4);
    for (const [name, run] of Object.entries(CALLS)) {
      visit(b);
      const told = await run().then((value) => JSON.stringify(value) ?? "", (error: Error) => `threw ${error.name}`);
      for (const secret of ["Hemd von A", "Antwort für A", "Look von A", "nie Neon.", "Hochzeit von A", a.email]) expect(told, name).not.toContain(secret);
      expect(await everything(a.id), name).toEqual(before);
    }
    expect((await one("SELECT revoked_at FROM auth.invitation WHERE id = $1", [of.invitation])).revoked_at).toBeNull();
    // Nothing of B points to a thing of A.
    const rest = JSON.stringify(await everything(b.id));
    for (const [name, id] of Object.entries(of)) expect(rest, name).not.toContain(id);
  });

  it("refuses ids and values that the interface never sends", async () => {
    visit(a);
    const before = await everything(a.id);
    const bad: [string, () => Promise<unknown>][] = [
      ["no id", () => wardrobe.deleteItemAction("' OR 1=1")],
      ["no availability", () => wardrobe.setAvailabilityAction(of.top, "sold" as never)],
      ["crop outside", () => wardrobe.setCropAction(of.top, { x: 0.9, y: 0, width: 0.9, height: 0.5 })],
      ["no day", () => day.loadDayAction("yesterday" as never)],
      ["a day that does not exist", () => day.loadDayAction("2026-02-30")],
      ["a day after the week", () => day.changePlanAction(inDays(7) as IsoDay, { occasion: "work" })],
      ["a day that is over", () => day.swapAction({ choice: inDays(-1) as IsoDay, itemIds: look(), outId: of.top, notToday: true, acceptMore: true })],
      ["no plan", () => week.planWeekAction("yes" as never)],
      ["no days to swap", () => week.swapDaysAction("today", "2026-13-01")],
      ["no day to clear", () => week.clearDayAction("' OR 1=1")],
      ["inherited occasion of a day", () => week.setPurposeAction(inDays(1), { occasion: "constructor" as never, note: "" })],
      ["a note that is too long", () => week.setPurposeAction(inDays(1), { occasion: "work", note: "x".repeat(201) })],
      ["six weekdays", () => week.saveUsualWeekAction(Array(6).fill("work"))],
      ["an unknown weekday", () => week.saveUsualWeekAction([...Array(6).fill("work"), "constructor"])],
      ["no journey", () => trips.deleteTripAction("' OR 1=1")],
      ["a bag that does not exist", () => trips.createTripAction(trip({ bag: "constructor" }))],
      ["a place outside the world", () => trips.createTripAction(trip({ place: { name: "x", latitude: 91, longitude: 0 } }))],
      ["a journey on a day that does not exist", () => trips.updateTripAction(of.trip, trip({ lastDay: "2027-02-30" }))],
      ["no entry", () => trips.changeEntryAction(of.trip, "x", { packed: true })],
      ["zero socks", () => trips.changeEntryAction(of.trip, of.entry, { count: 0 })],
      ["empty words", () => trips.addOwnEntryAction(of.trip, { label: " ", count: 1 })],
      ["no pieces", () => trips.addPiecesAction(of.trip, [])],
      ["an event without a name", () => events.createEventAction(event({ event: "  " }))],
      ["an event with a very long name", () => events.createEventAction(event({ event: "x".repeat(61) }))],
      ["an event on a day that does not exist", () => events.createEventAction(event({ day: "2027-02-30" }))],
      ["an event with an inherited occasion", () => events.updateEventAction(inDays(50), event({ occasion: "constructor" }))],
      ["a look of no pieces for an event", () => events.reserveLookAction(inDays(50), [])],
      ["no event", () => events.deleteEventAction("' OR 1=1")],
      ["no garments", () => day.wearAction([])],
      ["verdict 100", () => day.rateItemAction(of.top, 100 as never)],
      ["inherited reason", () => day.feedbackAction(look(), 1, ["constructor"])],
      ["inherited occasion", () => day.changePlanAction("today", { occasion: "constructor" })],
      ["too hot", () => day.changePlanAction("today", { manualWeather: { morning: 900, midday: 1, evening: 1, rain: false, wind: false } })],
      ["empty brand", () => chat.setBrandAction(of.top, " ")],
      ["no feature", () => style.acceptPreferencesAction({ kind: "worn", chosen: [{ feature: "", value: "x" }], notes: [] })],
      ["a language that does not exist", async () => { if (!(await settings.setLocaleAction("xx")).ok) throw new Error("refused"); }],
      ["step 99", () => style.saveAnswersAction({}, 99)],
    ];
    for (const [name, run] of bad) await expect(run(), name).rejects.toThrow();
    expect(await settings.saveProfileAction(profile({ defaultOccasion: "constructor" }))).toMatchObject({ ok: false });
    expect(await settings.saveFormatsAction({ region: "XX" as never })).toMatchObject({ ok: false });
    expect(await settings.saveFormatsAction({}, "Mars/Olympus")).toMatchObject({ ok: false });
    expect(await settings.saveProfileAction(profile({ neverTerms: ["x".repeat(41)] }))).toMatchObject({ ok: false });
    expect(await wardrobe.updateItemAction(of.top, edit({ shopUrl: "javascript:alert(1)" }))).toMatchObject({ ok: false });
    expect(await style.saveMemoryAction({ id: null, text: " ", validUntil: null })).toMatchObject({ ok: false });
    expect(await everything(a.id)).toEqual(before);
  });
});

describe("own things", () => {
  let c: Person;
  beforeAll(async () => {
    c = await member("c");
    await runAsUser(c.id, (tx) => getProfile(tx, c.id, "de"));
  });
  beforeEach(() => visit(c));
  const mine = () => one("SELECT * FROM app.profiles WHERE user_id = $1", [c.id]);

  it("garments can be changed, lent and deleted", async () => {
    const id = await createTestItem(c.id);
    const row = () => one("SELECT * FROM app.items WHERE id = $1", [id]);
    expect(await wardrobe.updateItemAction(id, edit({ name: "Hemd", material: "Leinen" }))).toEqual({ ok: true });
    // Base colour, further fabric colours and the colours of a print stay apart.
    const looks = { colorName: "schwarz", colorHex: "#1c1c1e", secondaryColors: [{ name: "white", hex: "#ffffff" }], printColors: [{ name: "Blutrot", hex: "#8a0303" }], pattern: "striped", fit: "boxy", notes: "Geschenk" };
    expect(await wardrobe.updateItemAction(id, edit({ name: "Hemd", material: "Leinen", ...looks }))).toEqual({ ok: true });
    expect(await row()).toMatchObject({
      color_name: "black", secondary_colors: looks.secondaryColors, print_colors: looks.printColors, pattern: "striped", fit: "Boxy", notes: "Geschenk",
      provenance: { color: "confirmed", secondaryColors: "confirmed", printColors: "confirmed", fit: "confirmed" },
    });
    expect(await wardrobe.updateItemAction(id, edit({ printColors: [{ name: "x", hex: "url(evil)" }] }))).toMatchObject({ ok: false });
    await wardrobe.setAvailabilityAction(id, "lent");
    await wardrobe.setCropAction(id, { x: 0, y: 0, width: 0.5, height: 0.5 });
    expect(await chat.setBrandAction(id, "Laufgut")).toEqual({ ok: true });
    expect(await day.rateItemAction(id, 1)).toEqual({ ok: true });
    expect(await row()).toMatchObject({ name: "Hemd", material: "linen", availability: "lent", brand: "Laufgut", provenance: { material: "confirmed" }, crop: { width: 0.5 } });
    await wardrobe.setCropAction(id, null);
    expect((await row()).crop).toBeNull();
    await wardrobe.deleteItemAction(id);
    expect(await row()).toBeUndefined();
    expect(await wardrobe.updateItemAction(id, edit())).toMatchObject({ ok: false });
    expect(await chat.setBrandAction(id, "x")).toMatchObject({ ok: false });
  });

  it("memories can be added, changed, muted and forgotten, up to a limit", async () => {
    const all = () => runAsUser(c.id, (tx) => tx.select().from(memories));
    expect(await style.saveMemoryAction({ id: null, text: "Mag Cord.", validUntil: null })).toEqual({ ok: true });
    const [{ id }] = await all();
    expect(await style.saveMemoryAction({ id, text: "Mag Leinen.", validUntil: "2027-01-31" })).toEqual({ ok: true });
    await style.changeMemoryAction(id, "mute");
    expect(await all()).toMatchObject([{ text: "Mag Leinen.", validUntil: "2027-01-31", muted: true }]);
    await style.changeMemoryAction(id, "delete");
    expect(await all()).toEqual([]);
    expect(await style.saveMemoryAction({ id, text: "Weg", validUntil: null })).toMatchObject({ ok: false });
    await runAsUser(c.id, (tx) => tx.insert(memories).values(Array.from({ length: 100 }, (_, i) => ({ userId: c.id, text: `Satz ${i}` }))));
    expect(await style.saveMemoryAction({ id: null, text: "Einer zu viel", validUntil: null })).toMatchObject({ ok: false, text: expect.stringContaining("100") });
    await style.resetMemoryAction();
    expect(await all()).toEqual([]);
  });

  it("learned preferences follow the person, and learning can be switched off", async () => {
    const key = "color:grün";
    const row = async () => (await runAsUser(c.id, (tx) => tx.select().from(learnedPreferences))).find((p) => p.key === key);
    await runAsUser(c.id, (tx) => tx.insert(learnedPreferences).values({ userId: c.id, key, weight: -0.1 }));
    await style.changeLearnedAction(key, "mute");
    expect(await row()).toMatchObject({ muted: true });
    await style.changeLearnedAction(key, "confirm");
    expect(await row()).toMatchObject({ confirmed: true, muted: false, weight: expect.closeTo(-0.6) });
    await style.changeLearnedAction(key, "delete");
    expect(await row()).toBeUndefined();
    await style.setLearningAction(false);
    expect(await day.rateItemAction(await createTestItem(c.id), 1)).toMatchObject({ ok: false });
    await style.setLearningAction(true);
  });

  it("the questions about style are saved, closed and taken back", async () => {
    expect(await style.saveAnswersAction({ colors: { Blau: "often" } } as never, 2)).toEqual({ ok: true });
    expect(await mine()).toMatchObject({ onboarding_step: 2 });
    expect(await style.saveAnswersAction({ colors: 5 } as never)).toEqual({ ok: false });
    await style.closeOnboardingAction("done");
    await style.closeOnboardingAction("later");
    expect((await mine()).onboarding).toBe("done");
    await style.clearStyleAction();
    expect((await mine()).style).toEqual({});
  });

  it("an event gets a look, moves with it and is deleted", async () => {
    const mineToo = [await createTestItem(c.id), await createTestItem(c.id, { category: "pants", layer: null }), await createTestItem(c.id, { category: "shoes", layer: null })];
    const row = () => one("SELECT day::text, event, current_look FROM app.day_plans WHERE user_id = $1 AND event IS NOT NULL", [c.id]);
    expect(await events.createEventAction(event({ day: inDays(-1) }))).toEqual({ ok: false, text: "Dieser Tag ist schon vorbei." });
    expect(await events.createEventAction(event({ event: " Taufe " }))).toEqual({ ok: true, day: inDays(60) });
    expect(await events.reserveLookAction(inDays(60), mineToo)).toEqual({ ok: true, day: inDays(60) });
    expect(await events.updateEventAction(inDays(60), event({ event: "Taufe", day: inDays(61) }))).toEqual({ ok: true, day: inDays(61) });
    expect(await row()).toEqual({ day: inDays(61), event: "Taufe", current_look: expect.arrayContaining(mineToo) });
    await events.deleteEventAction(inDays(61));
    expect(await row()).toBeUndefined();
  });

  it("a journey is packed, changed and deleted", async () => {
    const mineToo = [await createTestItem(c.id, { name: "Hemd 1" }), await createTestItem(c.id, { name: "Hemd 2" }), await createTestItem(c.id, { category: "pants", layer: null }), await createTestItem(c.id, { category: "shoes", layer: null })];
    expect(await trips.createTripAction(trip({ firstDay: inDays(-2) }))).toEqual({ ok: false, text: "Der erste Tag liegt in der Vergangenheit." });
    const saved = await trips.createTripAction(trip({ firstDay: inDays(20), lastDay: inDays(21) }));
    const id = saved.ok ? saved.id : "";
    expect(await trips.createTripAction(trip({ firstDay: inDays(21), lastDay: inDays(25) }))).toMatchObject({ ok: false, text: expect.stringContaining("Lissabon") });
    const entries = async () => (await asAdmin((client) => client.query("SELECT * FROM app.trip_items WHERE trip_id = $1", [id]))).rows;
    const socks = (await entries()).find((e) => e.label === "Socken")!;
    await trips.changeEntryAction(id, socks.id, { packed: true, count: 3 });
    expect((await entries()).find((e) => e.id === socks.id)).toMatchObject({ packed: true, count: 3 });
    expect(await trips.addOwnEntryAction(id, { label: " Sonnencreme ", count: 1 })).toMatchObject({ ok: true, view: { trip: { entries: expect.arrayContaining([expect.objectContaining({ label: "Sonnencreme" })]) } } });
    expect(await trips.addPiecesAction(id, mineToo)).toMatchObject({ ok: true });
    expect((await trips.closetForTripAction(id)).map((p) => p.id)).not.toEqual(expect.arrayContaining([mineToo[0]]));
    expect(await trips.planTripAction(id, true)).toMatchObject({ ok: true, view: { days: [{ state: "planned" }, { state: "planned" }] } });
    // The buttons of a day work with the days of a journey too, also far ahead.
    expect(await week.swapDaysAction(inDays(20), inDays(21), id)).toMatchObject({ ok: true, view: { trip: { id } } });
    expect(await week.setPurposeAction(inDays(21), { occasion: "culture", note: "Konzert" }, id)).toMatchObject({ ok: true, view: { days: [{}, { occasion: "culture", note: "Konzert" }] } });
    expect(await week.clearDayAction(inDays(20), id)).toMatchObject({ ok: true, view: { days: [{ state: "open" }, {}] } });
    expect(await trips.keepBagAction(id)).toMatchObject({ ok: true });
    expect(await trips.removeEntryAction(id, socks.id)).toMatchObject({ ok: true });
    expect(await trips.updateTripAction(id, trip({ firstDay: inDays(20), lastDay: inDays(20), bag: "suitcase" }))).toEqual({ ok: true, id });
    // Thirty times in five minutes is enough: saving and packing count together, and the days stay as they are.
    await asAdmin((client) => client.query(`UPDATE auth."rateLimit" SET count = 30 WHERE key LIKE $1`, [`app:trip:${c.id}:%`]));
    expect(await trips.planTripAction(id, true)).toMatchObject({ ok: false, text: expect.stringContaining("Zu viele Versuche"), view: { trip: { id }, days: [{ state: "planned" }] } });
    expect(await trips.updateTripAction(id, trip({ firstDay: inDays(22), lastDay: inDays(22) }))).toMatchObject({ ok: false, text: expect.stringContaining("Zu viele Versuche") });
    await asAdmin((client) => client.query(`DELETE FROM auth."rateLimit" WHERE key LIKE $1`, [`app:trip:${c.id}:%`]));
    await trips.deleteTripAction(id);
    expect(await entries()).toEqual([]);
    expect(await trips.planTripAction(id, false)).toBeNull();
    expect(await week.clearDayAction(inDays(20), id)).toBeNull();
    for (const item of mineToo) await wardrobe.deleteItemAction(item);
  });

  it("the weather comes for the saved place, and its absence is no error", async () => {
    const quiet = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await day.refreshWeatherAction()).toBe(false); // no place yet
    expect(await settings.saveProfileAction(profile())).toMatchObject({ ok: true });
    expect(await mine()).toMatchObject({ location_name: "Berlin", latitude: 52.52, never_terms: ["Neon"], default_occasion: "work" });
    expect(await day.refreshWeatherAction()).toBe(false);
    const weather = await startMockWeather(0);
    env().weatherUrl = env().geocodingUrl = `http://127.0.0.1:${weather.port}`;
    try {
      expect(await day.refreshWeatherAction()).toBe(true);
      // A place in another country brings its clock along.
      await asAdmin((c) => c.query("UPDATE app.profiles SET timezone = 'America/New_York' WHERE user_id = $1", [a.id]));
      expect(await settings.saveProfileAction(profile({ place: { name: "Potsdam", latitude: 52.4, longitude: 13.06 } }))).toMatchObject({ ok: true });
      expect(await mine()).toMatchObject({ location_name: "Potsdam", timezone: "Europe/Berlin" });
    } finally {
      env().weatherUrl = env().geocodingUrl = NOBODY;
      quiet.mockRestore();
      await weather.close();
    }
    expect(await settings.saveProfileAction(profile({ place: null }))).toMatchObject({ ok: true });
    expect(await mine()).toMatchObject({ location_name: null, latitude: null, longitude: null });
  });

  it("the provider can be saved and removed, and the key never comes back", async () => {
    const saved = await settings.saveAiAction(ai());
    expect(saved).toMatchObject({ ok: true, value: { hasKey: true, keyLast4: "-key" } });
    expect(JSON.stringify(saved)).not.toContain("words-instead");
    expect(await settings.saveAiAction(ai({ baseUrl: "http://127.0.0.1/v1" }))).toMatchObject({ ok: false });
    expect(await settings.saveAiAction(ai({ baseUrl: "" }))).toMatchObject({ ok: false });
    await settings.deleteAiAction();
    expect(await settings.listModelsAction("key")).toMatchObject({ ok: false, text: expect.stringContaining("kein KI-Anbieter") });
    expect(await settings.testAiAction("key")).toMatchObject({ ok: false });
  });

  it("chat answers can be judged and cleaned up", async () => {
    const [{ id }] = await runAsUser(c.id, (tx) => tx.insert(chatMessages).values({ userId: c.id, requestKey: randomUUID(), role: "noise", text: "x", data: { brand: { itemId: randomUUID(), brand: "y" } } as never }).returning({ id: chatMessages.id }));
    expect(await chat.rateAnswerAction({ about: "message", id, verdict: 1, reasons: [], note: "gut" })).toEqual({ ok: true });
    await chat.declineBrandAction(id);
    expect(await runAsUser(c.id, (tx) => tx.select().from(chatMessages))).toMatchObject([{ data: {}, feedback: { verdict: 1, note: "gut" } }]);
    await chat.clearChatAction();
    expect(await runAsUser(c.id, (tx) => tx.$count(chatMessages))).toBe(0);
  });
});

describe("invitations", () => {
  it("are made and withdrawn by the operator only, and let one person in", async () => {
    visit(operator);
    const { url } = await settings.createInvitationAction("für D");
    const token = new URL(url).hash.slice(1);
    const { id, token_hash: stored } = await one("SELECT id, token_hash FROM auth.invitation WHERE note = 'für D'");
    expect(token.length).toBeGreaterThan(40);
    expect(stored).not.toContain(token);
    const join = (email: string, more: object = {}) => account.joinAction(null, form({ token, name: "D", email, password: PASSWORD, ...more }));
    visit();
    expect(await join("no address")).toMatchObject({ tone: "error" });
    expect(await join("d@actions.test", { password: "short" })).toMatchObject({ text: expect.stringContaining("10 Zeichen") });
    expect(await join(a.email)).toMatchObject({ text: expect.stringContaining("schon ein Konto") });
    await expect(join("d@actions.test", { role: "operator" })).rejects.toMatchObject(redirected("/"));
    expect(await one(`SELECT role FROM auth."user" WHERE email = 'd@actions.test'`)).toEqual({ role: "member" });
    expect(await join("e@actions.test")).toMatchObject({ text: expect.stringContaining("wurde schon benutzt") });
    visit(operator);
    await settings.revokeInvitationAction(of.invitation);
    expect((await one("SELECT revoked_at FROM auth.invitation WHERE id = $1", [of.invitation])).revoked_at).not.toBeNull();
    await settings.revokeInvitationAction(id); // too late, it was used
    expect((await one("SELECT revoked_at FROM auth.invitation WHERE id = $1", [id])).revoked_at).toBeNull();
  });

  it("cannot be replaced by a guessed setup code", async () => {
    visit(undefined, "203.0.113.20");
    const guess = () => account.setupAction(null, form({ code: "guess", name: "X", email: `${randomUUID()}@actions.test`, password: PASSWORD }));
    for (let i = 0; i < 10; i++) expect(await guess()).toMatchObject({ text: expect.stringContaining("Einrichtungscode") });
    expect(await guess()).toMatchObject({ text: expect.stringContaining("Zu viele Versuche") });
  });
});

describe("language", () => {
  const wrong = async () => (await account.signInAction(null, form({ email: "nobody@actions.test", password: "wrong password" })))?.text;

  it("can be chosen before the sign-in, for this browser", async () => {
    visit();
    expect(await wrong()).toBe("E-Mail-Adresse oder Passwort stimmt nicht.");
    expect(await settings.setLocaleAction("en")).toEqual({ ok: true });
    expect(await wrong()).toBe("The email address or password is wrong.");
  });

  it("keeps the look that was confirmed, for this person only, and changes nothing else", async () => {
    const [who, other] = [await member("look"), await member("otherlook")];
    for (const p of [who, other]) await runAsUser(p.id, (tx) => getProfile(tx, p.id, "de"));
    const row = (id: string) => one("SELECT * FROM app.profiles WHERE user_id = $1", [id]) as Promise<Record<string, unknown>>;
    const [before, others] = [await row(who.id), await row(other.id)];
    expect(before).toMatchObject({ theme_id: "noise", appearance_mode: "dark", theme_updated_at: null });
    visit(who);
    for (const [theme, mode] of [["gone", "dark"], ["noise", "sepia"], ["constructor", "dark"], ["", ""]]) expect(await settings.applyAppearanceAction(theme, mode)).toEqual({ ok: false });
    expect(await row(who.id)).toEqual(before);
    expect(current.jar.size).toBe(0);
    expect(await settings.applyAppearanceAction("blush", "system")).toEqual({ ok: true });
    expect(await row(who.id)).toEqual({ ...before, theme_id: "blush", appearance_mode: "system", theme_updated_at: expect.any(Date) });
    expect(current.jar.get("outfitnoise-theme")).toBe("blush.system");
    expect(await row(other.id)).toEqual(others);
    // The next account in this browser gets its own look, not the one of the person before.
    const { getAppearance } = await import("@/themes/server");
    expect(await getAppearance()).toEqual({ theme: "blush", mode: "system" });
    current.headers = new Headers({ cookie: other.cookie });
    expect(await getAppearance()).toEqual({ theme: "noise", mode: "dark" });
    // Without an account the cookie counts, but only with names from the registry.
    current.headers = new Headers();
    expect(await getAppearance()).toEqual({ theme: "blush", mode: "system" });
    current.jar.set("outfitnoise-theme", "<script>.dark");
    expect(await getAppearance()).toEqual({ theme: "noise", mode: "dark" });
  });

  it("falls back to the original look when a theme no longer exists", async () => {
    const who = await member("gonelook");
    await runAsUser(who.id, (tx) => getProfile(tx, who.id, "de"));
    await runAsUser(who.id, (tx) => tx.update(profiles).set({ themeId: "retired" }));
    visit(who);
    const { getAppearance } = await import("@/themes/server");
    expect(await getAppearance()).toEqual({ theme: "noise", mode: "dark" });
    expect(await settings.applyAppearanceAction("earth", "light")).toEqual({ ok: true });
    expect(await getAppearance()).toEqual({ theme: "earth", mode: "light" });
  });

  it("belongs to the person after that, keeps the session and everything else, and reaches the next device", async () => {
    const who = await member("speaks");
    await runAsUser(who.id, (tx) => getProfile(tx, who.id, "de"));
    visit(who);
    await settings.saveProfileAction(profile());
    const before = await one("SELECT * FROM app.profiles WHERE user_id = $1", [who.id]);
    expect(await settings.setLocaleAction("en")).toEqual({ ok: true });
    expect(await one("SELECT * FROM app.profiles WHERE user_id = $1", [who.id])).toEqual({ ...before, locale: "en" });
    visit(who); // another browser: German, without the cookie
    expect(await settings.deleteAccountAction("wrong password")).toEqual({ ok: false, text: "The password is wrong. Nothing was deleted." });
    expect(await settings.saveFormatsAction({ region: "US", temperature: "fahrenheit" }, "America/New_York")).toMatchObject({ ok: true });
    expect(await one("SELECT locale, formats, timezone FROM app.profiles WHERE user_id = $1", [who.id])).toEqual({ locale: "en", formats: { region: "US", temperature: "fahrenheit" }, timezone: "America/New_York" });
    // The mail follows the recipient, not whoever fills in the form.
    visit();
    await account.requestResetAction(null, form({ email: who.email }));
    await vi.waitFor(() => expect(mail.send).toHaveBeenCalledTimes(1));
    expect(mail.send.mock.calls[0][0].subject).toMatch(/password/i);
  });

  it("of an invitation is what the operator chose, and becomes the language of the new person", async () => {
    visit(operator);
    const { url } = await settings.createInvitationAction("for F", "en");
    expect(new URL(url).searchParams.get("lang")).toBe("en");
    expect(await one("SELECT locale FROM auth.invitation WHERE note = 'for F'")).toEqual({ locale: "en" });
    visit();
    current.headers.set("x-locale-hint", "en");
    await expect(account.joinAction(null, form({ token: new URL(url).hash.slice(1), name: "F", email: "f@actions.test", password: PASSWORD }))).rejects.toMatchObject(redirected("/"));
    expect(await one(`SELECT p.locale FROM app.profiles p JOIN auth."user" u ON u.id = p.user_id WHERE u.email = 'f@actions.test'`)).toEqual({ locale: "en" });
    visit(operator);
    expect(new URL((await settings.createInvitationAction("x", "xx")).url).searchParams.get("lang")).toBe("de"); // their own
  });
});

describe("account forms", () => {
  const works = (who: { cookie: string }) => { visit(who); return wardrobe.loadWardrobeAction().then(() => true, () => false); };

  it("sign in, and stop guesses at a password", async () => {
    const who = await member("guessed");
    const attempt = (email: string, password: string) => account.signInAction(null, form({ email, password }));
    visit();
    await expect(attempt(` ${who.email.toUpperCase()} `, PASSWORD)).rejects.toMatchObject(redirected("/"));
    visit();
    for (let i = 0; i < 5; i++) expect(await attempt(who.email, "wrong password")).toEqual({ tone: "error", text: "E-Mail-Adresse oder Passwort stimmt nicht." });
    expect(await attempt(who.email, PASSWORD)).toMatchObject({ text: expect.stringContaining("Zu viele Versuche") });
  });

  it("change the password only with the old one, and sign out every other device", async () => {
    const who = await member("changes");
    const other = { cookie: await signIn(who) };
    const next = "a completely new password";
    visit(who);
    expect(await account.changePasswordAction(null, form({ current: "wrong password", next }))).toMatchObject({ tone: "error" });
    expect(await account.changePasswordAction(null, form({ current: PASSWORD, next: "short" }))).toMatchObject({ tone: "error" });
    expect(await works(other)).toBe(true);
    visit(who);
    expect(await account.changePasswordAction(null, form({ current: PASSWORD, next }))).toMatchObject({ tone: "info" });
    expect(await works(other)).toBe(false);
    const [phone, laptop] = [{ cookie: await signIn({ email: who.email, password: next }) }, { cookie: await signIn({ email: who.email, password: next }) }];
    visit(phone);
    await account.signOutOthersAction();
    expect([await works(phone), await works(laptop)]).toEqual([true, false]);
    visit(phone);
    await account.signOutAction();
    expect(await works(phone)).toBe(false);
  });

  it("reset a password with the link from the mail, once", async () => {
    const who = await member("forgot");
    const answers = [];
    for (const email of [who.email, "nobody@actions.test"]) { visit(); answers.push(await account.requestResetAction(null, form({ email }))); }
    expect(answers[0]).toEqual(answers[1]);
    await vi.waitFor(() => expect(mail.send).toHaveBeenCalledTimes(1));
    const token = new URL(/https?:\/\/\S+/.exec(mail.send.mock.calls[0][0].text)![0]).pathname.split("/").at(-1)!;
    const reset = (password: string) => account.resetAction(null, form({ token, password }));
    expect(await reset("short")).toMatchObject({ tone: "error" });
    await expect(reset("a completely new password")).rejects.toMatchObject(redirected("/anmelden?neu=1"));
    expect(await reset("a second new password")).toMatchObject({ text: expect.stringContaining("schon benutzt") });
    expect(await works(who)).toBe(false);
  });

  it("delete the account only with its password", async () => {
    const who = await member("deletes");
    await runAsUser(who.id, (tx) => tx.insert(profiles).values({ userId: who.id, locale: "de" }));
    visit(who);
    expect(await settings.deleteAccountAction("wrong password")).toMatchObject({ ok: false, text: expect.stringContaining("nichts gelöscht") });
    expect(await settings.deleteAccountAction(PASSWORD)).toEqual({ ok: true });
    expect(await one(`SELECT id FROM auth."user" WHERE id = $1`, [who.id])).toBeUndefined();
    expect(await one("SELECT user_id FROM app.profiles WHERE user_id = $1", [who.id])).toBeUndefined();
    visit(a);
    for (let i = 0; i < 5; i++) expect((await settings.deleteAccountAction("wrong password")).text).toContain("stimmt nicht");
    expect(await settings.deleteAccountAction(PASSWORD)).toMatchObject({ ok: false, text: expect.stringContaining("Zu viele Versuche") });
    expect(await mediaOf(of.photo)).toBeTruthy();
  });
});
