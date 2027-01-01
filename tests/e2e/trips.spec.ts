// A journey from the first question to the last: packing, the list, the days away, packing by the AI, and deleting.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addDays } from "@/lib/domain/day";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { startMockWeather } from "../support/mock-weather";
import { settled } from "../support/settled";
import { noOverflow, personWithLook, sql, t } from "./support";

test.describe.configure({ mode: "serial" });
let mock: MockProvider;
let weather: Awaited<ReturnType<typeof startMockWeather>>;
let context: BrowserContext;
let page: Page;
let userId = "";
test.beforeAll(async ({ browser }) => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0" });
  weather = await startMockWeather(4011);
  context = await browser.newContext();
  page = await context.newPage();
  const { email } = await personWithLook(page, "trips");
  userId = sql(`SELECT id FROM auth.\\"user\\" WHERE email = '${email}'`);
  sql(`INSERT INTO app.items (user_id, category, layer, name) SELECT '${userId}', 'top', 'base', 'Hemd ' || n FROM generate_series(1, 8) n`);
  sql(`INSERT INTO app.items (user_id, category, name) SELECT '${userId}', c, c || n FROM generate_series(1, 2) n, unnest(ARRAY['pants', 'shoes']) c`);
});
test.afterAll(async () => { await Promise.all([mock?.close(), weather?.close(), context?.close()]); });

const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const inDays = (count: number) => addDays(today(), count);
const weekday = (ahead: number) => new Intl.DateTimeFormat(test.info().project.use.locale ?? "de-DE", { weekday: "long", timeZone: "UTC" }).format(new Date(`${inDays(ahead)}T12:00:00Z`));
const button = (name: string) => page.getByRole("button", { name, exact: true });
const entry = (name: string) => page.getByRole("checkbox", { name, exact: true });
/** The box itself lies under its label, so a person clicks on the label. */
const tick = (name: string) => page.locator("label").filter({ has: entry(name) }).click();
const planned = () => page.getByText(t("week.state.planned"), { exact: true });
const said = (text: string) => expect(page.locator("header [aria-live]")).toContainText(text);
/** On a phone the looks and the list take turns, on a desktop both are there. */
async function show(view: "looks" | "list") {
  const choice = button(t(`trips.view.${view}`));
  if (await choice.isVisible()) await choice.click();
}
async function fill(first: number, last: number, bag: "backpack" | "cabin" | "suitcase") {
  await page.getByRole("combobox", { name: t("places.search") }).fill("Berlin");
  await page.getByRole("listbox").getByRole("option").first().click();
  await page.getByLabel(t("trips.form.firstDay")).fill(inDays(first));
  await page.getByLabel(t("trips.form.lastDay")).fill(inDays(last));
  await page.getByText(t(`trips.bags.${bag}`, { litres: { backpack: 10, cabin: 20, suitcase: 40 }[bag] }), { exact: true }).last().click();
  await button(t("trips.form.submit")).click();
}
const opened = async () => { await page.waitForURL(/\/reisen\/[0-9a-f-]{36}$/, { timeout: 20_000 }); await settled(page); };

test("a trip begins on the page for later and gets a look for every day", async () => {
  await page.goto("/woche");
  await settled(page);
  await page.getByRole("link", { name: t("today.ahead"), exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("today.ahead"));
  await settled(page);
  await page.getByRole("main").getByRole("link", { name: t("navigation.addSheet.trip") }).click();
  await expect(page.getByRole("dialog", { name: t("trips.form.title") })).toBeVisible();
  await button(t("trips.form.submit")).click();
  await expect(page.getByText(t("trips.form.needsPlace"))).toBeVisible();
  await fill(3, 6, "cabin");
  await opened();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Berlin");
  await expect(planned()).toHaveCount(4);
  // The place search and the weather service got what they need, and nothing about the person.
  expect(weather.state.asked.at(-1)).toMatchObject({ path: "/v1/forecast", latitude: "52.52", longitude: "13.41" });
  await noOverflow(page, "a trip");
});

test("the packing list keeps ticks, counts, own words and pieces from the closet", async () => {
  await show("list");
  const [socks, passport] = [t("trips.usual.socks"), "Reisepass"];
  await expect(page.getByLabel(t("trips.list.count", { name: socks }))).toHaveValue("4");
  await tick(socks);
  await page.getByLabel(t("trips.list.count", { name: socks })).fill("6");
  await page.getByLabel(t("trips.list.count", { name: socks })).press("Enter");
  await page.getByRole("textbox", { name: t("trips.list.addOwn") }).fill(passport);
  await page.getByRole("main").getByRole("button", { name: t("trips.list.add"), exact: true }).click();
  await expect(entry(passport)).toBeVisible();
  await button(t("trips.list.addPiece")).click();
  const sheet = page.getByRole("dialog", { name: t("trips.pick.title") });
  await sheet.getByRole("searchbox").fill("Hemd");
  await expect(sheet.locator("label").first()).toContainText("Hemd");
  const shirt = await sheet.getByRole("checkbox").first().evaluate((box: HTMLInputElement) => box.labels![0].querySelector("span span")!.textContent!);
  await sheet.locator("label").first().click();
  await button(t("trips.pick.submit", { count: 1 })).click();
  await expect(sheet).toBeHidden();
  await expect(entry(shirt)).toBeVisible();
  await button(t("trips.list.remove", { name: t("trips.usual.charger") })).click();
  await expect(entry(t("trips.usual.charger"))).toHaveCount(0);
  await noOverflow(page, "a packing list");
  await page.reload();
  await settled(page);
  // Whoever has begun to pack comes back to the list, also on a phone.
  await expect(entry(socks)).toBeChecked();
  await expect(page.getByLabel(t("trips.list.count", { name: socks }))).toHaveValue("6");
  for (const name of [passport, shirt]) await expect(entry(name)).not.toBeChecked();
  await expect(entry(t("trips.usual.charger"))).toHaveCount(0);
});

test("other days and another bag pack again, and two trips never overlap", async () => {
  await button(t("common.change")).first().click();
  const sheet = page.getByRole("dialog", { name: t("trips.form.edit") });
  await sheet.getByLabel(t("trips.form.lastDay")).fill(inDays(5));
  await sheet.getByText(t("trips.bags.backpack", { litres: 10 }), { exact: true }).click();
  await sheet.getByRole("button", { name: t("trips.form.submit") }).click();
  await expect(sheet).toBeHidden({ timeout: 20_000 });
  await expect(page.getByRole("main").locator("header")).toContainText(t("trips.bags.backpack", { litres: 10 }));
  await show("looks");
  await expect(planned()).toHaveCount(3);
  // The address of the list in 0.15.0.
  await page.goto("/reisen");
  await expect(page).toHaveURL(/\/spaeter$/);
  await settled(page);
  await button(t("trips.new")).click();
  await fill(5, 8, "suitcase");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Berlin");
  await page.getByLabel(t("trips.form.firstDay")).fill(inDays(40));
  await button(t("trips.form.submit")).click();
  await opened();
  // No forecast reaches that far, so it is the weather of the same days last year.
  await expect(page.getByText(t("trips.weather.lastYear"))).toBeVisible();
  expect(weather.state.asked.at(-1)!.path).toBe("/v1/archive");
  expect(sql(`SELECT count(*) FROM app.trips WHERE user_id = '${userId}'`)).toBe("2");
});

test("on the way, today and the week show the weather there and the clothes from the bag", async () => {
  await page.goto("/spaeter");
  await settled(page);
  await button(t("trips.new")).click();
  await fill(0, 1, "cabin");
  await opened();
  await expect(page.getByRole("main").locator("header")).toContainText(t("trips.when.now"));
  const place = await page.getByRole("heading", { level: 1 }).textContent();
  const packed = sql(`SELECT string_agg(i.item_id::text, ',') FROM app.trip_items i JOIN app.trips t ON t.id = i.trip_id WHERE t.user_id = '${userId}' AND t.first_day = '${today()}' AND i.item_id IS NOT NULL`).split(",");
  await page.goto("/");
  await settled(page);
  await expect(page.getByRole("link", { name: t("today.trip", { place: place! }) })).toBeVisible();
  await button(t("today.wear")).click();
  await expect.poll(() => sql(`SELECT count(*) FROM app.wear_log WHERE user_id = '${userId}'`)).not.toBe("0");
  for (const id of sql(`SELECT o.item_id FROM app.wear_log w JOIN app.outfit_items o ON o.outfit_id = w.outfit_id WHERE w.user_id = '${userId}'`).split("\n")) expect(packed).toContain(id);
  await page.goto("/woche");
  await settled(page);
  const card = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: weekday(1), exact: true }) });
  await card.getByRole("link", { name: place!, exact: true }).click();
  await opened();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(place!);
});

test("trips and events share one list, the next first and the latest of the past first", async () => {
  sql(`INSERT INTO app.day_plans (user_id, day, occasion, event) VALUES ('${userId}', '${inDays(20)}', 'celebration', 'Ahead'), ('${userId}', '${inDays(-3)}', 'dinner', 'Over')`);
  sql(`INSERT INTO app.trips (user_id, place, latitude, longitude, first_day, last_day, bag, occasion) VALUES ('${userId}', 'Long ago', 52.5, 13.4, '${inDays(-9)}', '${inDays(-8)}', 'cabin', 'casual')`);
  await page.goto("/spaeter");
  await settled(page);
  const names = await page.getByRole("main").getByRole("heading", { level: 3 }).allTextContents();
  // Under way now, in three days, the event, in forty days. Then what is over.
  expect(names.map((name) => name.replace(/^Berlin.*/, "Berlin"))).toEqual(["Berlin", "Berlin", "Ahead", "Berlin", "Over", "Long ago"]);
  sql(`DELETE FROM app.day_plans WHERE user_id = '${userId}' AND event IS NOT NULL; DELETE FROM app.trips WHERE user_id = '${userId}' AND place = 'Long ago'`);
});

test("the AI packs without learning where the trip goes or when it is", async () => {
  await page.goto("/einstellungen#ki");
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("test-key-trips-WXYZ");
  await page.getByLabel(t("settings.ai.textModel")).fill("mock-text");
  await page.getByRole("button", { name: t("settings.ai.test") }).click();
  await expect(page.getByText(t("settings.ai.works", { part: t("settings.ai.testText") }))).toBeVisible();
  sql(`UPDATE app.ai_settings SET rerank_enabled = true WHERE user_id = '${userId}'`);
  const id = sql(`SELECT id FROM app.trips WHERE user_id = '${userId}' AND first_day = '${inDays(40)}'`);
  await page.goto(`/reisen/${id}`);
  await settled(page);
  const before = mock.requests.length;
  await button(t("trips.ai.plan")).click();
  await said(t("week.ai.done", { count: 4 }));
  await expect(page.getByRole("listitem").filter({ hasText: "Tag 1" }).first()).toBeVisible();
  const sent = JSON.stringify(mock.requests.slice(before).map((r) => r.body));
  expect(sent).toMatch(/task\W+week/);
  for (const secret of ["Berlin", inDays(40), "52.52", "13.41"]) expect(sent).not.toContain(secret);
  await noOverflow(page, "a trip packed by the AI");
});

test("everything stays usable on a small phone with large text", async () => {
  const before = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/spaeter", page.url()]) {
    await page.goto(path);
    await settled(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await noOverflow(page, `${path} at 320 px with 200 % text`);
  }
  await show("list");
  await noOverflow(page, "the packing list at 320 px with 200 % text");
  await page.setViewportSize(before);
});

test("deleting asks first, frees the days that are left and keeps the diary", async () => {
  const id = sql(`SELECT id FROM app.trips WHERE user_id = '${userId}' AND first_day = '${today()}'`);
  await page.goto(`/reisen/${id}`);
  await settled(page);
  await button(t("common.delete")).click();
  const sheet = page.getByRole("dialog", { name: t("trips.form.delete") });
  await sheet.getByRole("button", { name: t("common.keep") }).click();
  await expect(sheet).toBeHidden();
  await button(t("common.delete")).click();
  await sheet.getByRole("button", { name: t("trips.form.deleteFinal") }).click();
  await page.waitForURL(/\/spaeter$/);
  await settled(page);
  expect(sql(`SELECT count(*) FROM app.trips WHERE id = '${id}'`)).toBe("0");
  expect(sql(`SELECT count(*) FROM app.wear_log WHERE user_id = '${userId}'`)).toBe("1");
  expect(sql(`SELECT count(*) FROM app.day_plans WHERE user_id = '${userId}' AND day = '${inDays(1)}' AND planned_look IS NOT NULL`)).toBe("0");
  await page.goto(`/reisen/${id}`);
  await expect(page.getByText(t("common.notFound.title"))).toBeVisible();
});
