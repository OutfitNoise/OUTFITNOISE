// The next seven days: planning by the rules, changing days, the usual week, and planning by the AI.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addDays, type OccasionId } from "@/lib/domain/day";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { settled } from "../support/settled";
import { noOverflow, personWithLook, sql, t } from "./support";

test.describe.configure({ mode: "serial" });
let mock: MockProvider;
let context: BrowserContext;
let page: Page;
let userId = "";
test.beforeAll(async ({ browser }) => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0" });
  context = await browser.newContext();
  page = await context.newPage();
  const { email } = await personWithLook(page, "week");
  userId = sql(`SELECT id FROM auth.\\"user\\" WHERE email = '${email}'`);
  // Eight tops, three trousers and three pairs of shoes are enough for seven days without a repetition.
  sql(`INSERT INTO app.items (user_id, category, layer, name) SELECT '${userId}', 'top', 'base', 'Hemd ' || n FROM generate_series(1, 8) n`);
  sql(`INSERT INTO app.items (user_id, category, name) SELECT '${userId}', c, c || n FROM generate_series(1, 2) n, unnest(ARRAY['pants', 'shoes']) c`);
});
test.afterAll(async () => { await Promise.all([mock?.close(), context?.close()]); });

const locale = () => test.info().project.use.locale ?? "de-DE";
const weekday = (day: string) => new Intl.DateTimeFormat(locale(), { weekday: "long", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
const today = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date());
const nameOf = (ahead: number) => weekday(addDays(today(), ahead));
const card = (ahead: number) => page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: nameOf(ahead), exact: true }) });
const plans = (select: string) => sql(`SELECT ${select} FROM app.day_plans WHERE user_id = '${userId}'`);
const button = (name: string) => page.getByRole("button", { name, exact: true });
const said = (text: string | RegExp) => expect(page.locator("header [aria-live]")).toContainText(text);

test("nothing is planned before the person asks for it", async () => {
  await page.goto("/");
  await page.getByRole("link", { name: t("today.week"), exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(t("today.week"));
  await expect(page.getByText(t("week.state.open"), { exact: true })).toHaveCount(7);
  expect(plans("count(*)")).toBe("0");
  await button(t("week.plan")).click();
  await said(t("week.done.planned", { count: 7 }));
  await expect(page.getByText(t("week.state.planned"), { exact: true })).toHaveCount(7);
  expect(plans("count(DISTINCT planned_look)")).toBe("7");
  // The addition of the AI is only there for people who switched it on.
  await expect(button(t("week.ai.plan"))).toHaveCount(0);
  await noOverflow(page, "planned week");
});

test("a day can be swapped, emptied and filled again, also with the keyboard", async () => {
  const swap = card(1).getByRole("button", { name: t("week.swap") });
  await swap.focus();
  await page.keyboard.press("Enter");
  const sheet = page.getByRole("dialog", { name: t("week.swapWith.title") });
  await expect(sheet).toBeVisible();
  await sheet.getByRole("button", { name: nameOf(3) }).press("Enter");
  await said(t("week.done.swapped", { first: nameOf(1), second: nameOf(3) }));
  for (const ahead of [1, 3]) await expect(card(ahead).getByText(t("week.state.fixed"), { exact: true })).toBeVisible();
  await card(5).getByRole("button", { name: t("week.clear") }).click();
  await said(t("week.done.cleared", { day: nameOf(5) }));
  await expect(card(5).getByText(t("week.state.open"), { exact: true })).toBeVisible();
  await button(t("week.fill")).click();
  await said(t("week.done.planned", { count: 1 }));
  await page.reload();
  await expect(page.getByText(t("week.state.planned"), { exact: true })).toHaveCount(5);
  await expect(page.getByText(t("week.state.fixed"), { exact: true })).toHaveCount(2);
});

test("the usual week sets the occasions, and a single day can differ", async () => {
  await button(t("week.usual.set")).click();
  const sheet = page.getByRole("dialog", { name: t("week.usual.title") });
  // Escape closes an open list alone. The sheet with everything chosen so far stays.
  await sheet.getByRole("combobox").first().click();
  await expect(page.locator("select:open")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.locator("select:open")).toHaveCount(0);
  await expect(sheet).toBeVisible();
  for (const list of await sheet.getByRole("combobox").all()) await list.selectOption("work");
  await sheet.getByRole("button", { name: t("week.usual.save") }).click();
  await said(t("week.done.usual"));
  const occasion = (ahead: number, id: OccasionId) => card(ahead).getByRole("button", { name: t("week.occasion", { day: nameOf(ahead), occasion: t(`vocabulary.occasions.${id}`) }) });
  await expect(occasion(2, "work")).toBeVisible();
  // The occasion and own words for a day, with the keyboard. The focus comes back to the day.
  await occasion(4, "work").press("Enter");
  const day = page.getByRole("dialog", { name: t("today.plan.title") });
  await day.getByRole("radio", { name: t("vocabulary.occasions.celebration") }).check();
  await day.getByLabel(t("today.plan.note")).fill("Hochzeit von Anna, draußen");
  await day.getByRole("button", { name: t("common.save") }).press("Enter");
  await said(t("week.done.note.saved", { day: nameOf(4) }));
  await expect(occasion(4, "celebration")).toBeFocused();
  await expect(card(4)).toContainText("Hochzeit von Anna, draußen");
  // The days with a look the person moved keep the occasion this look was chosen for.
  await expect(occasion(1, "casual")).toBeVisible();
  await page.goto(`/?tag=${addDays(today(), 4)}`);
  await settled(page);
  await page.getByRole("button", { name: t("today.occasion", { occasion: t("vocabulary.occasions.celebration") }) }).click();
  await expect(day.getByLabel(t("today.plan.note"))).toHaveValue("Hochzeit von Anna, draußen");
  await page.goto("/woche");
  await settled(page);
});

test("the page of a later day shows the planned look, keeps a changed one and leads back", async () => {
  await card(2).getByRole("link", { name: nameOf(2) }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(nameOf(2));
  await settled(page);
  await expect(button(t("today.wear"))).toHaveCount(0);
  await page.getByRole("button", { name: t("today.later.keep", { day: nameOf(2) }) }).click();
  await expect(page.getByText(t("today.later.kept", { day: nameOf(2) }))).toBeVisible();
  await noOverflow(page, "later day");
  await page.getByRole("link", { name: t("today.week") }).click();
  await expect(card(2).getByText(t("week.state.fixed"), { exact: true })).toBeVisible();
  // A day that is over or far away leads to today instead of an error.
  for (const ahead of [-1, 30]) {
    await page.goto(`/?tag=${addDays(today(), ahead)}`);
    await expect(page).toHaveURL(/\/$/);
  }
});

test("the AI plans the days the person has not decided, one after the other", async () => {
  await page.goto("/einstellungen#ki");
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("test-key-week-WXYZ");
  await page.getByLabel(t("settings.ai.textModel")).fill("mock-text");
  await page.getByRole("button", { name: t("settings.ai.test") }).click();
  await expect(page.getByText(t("settings.ai.works", { part: t("settings.ai.testText") }))).toBeVisible();
  sql(`UPDATE app.ai_settings SET rerank_enabled = true WHERE user_id = '${userId}'`);
  await page.goto("/woche");
  await settled(page);
  const asked = () => mock.requests.filter((r) => JSON.stringify(r.body ?? "").match(/task\W+week/)).length;
  expect(asked()).toBe(0);
  // The provider answers only after the page has said that it is waiting.
  const { promise: seen, resolve: answer } = Promise.withResolvers<null>();
  mock.setAnswer(() => seen);
  await button(t("week.ai.plan")).click();
  await expect(page.getByText(t("week.ai.planning"))).toBeVisible();
  await expect(button(t("week.ai.plan"))).toBeDisabled();
  answer(null);
  await said(t("week.ai.done", { count: 4 }));
  expect(asked()).toBe(1);
  // Title of the mock for the days of today and in six days; the three decided ones stay as they are.
  await expect(card(0)).toContainText("Tag 1");
  await expect(card(6)).toContainText("Tag 7");
  for (const ahead of [1, 2, 3]) await expect(card(ahead).getByText(t("week.state.fixed"), { exact: true })).toBeVisible();
  await noOverflow(page, "week by the AI");
  mock.setMode("500");
  const before = plans("string_agg(planned_look::text, '|' ORDER BY day)");
  await button(t("week.ai.plan")).click();
  await expect(page.locator("header").getByRole("alert")).toBeVisible();
  await expect(card(0)).toContainText("Tag 1");
  expect(plans("string_agg(planned_look::text, '|' ORDER BY day)")).toBe(before);
});

test("the four words of the title stay whole on a small phone with large text", async () => {
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ["/", "/?tag=morgen", "/woche", "/spaeter"]) {
    await page.goto(path);
    await settled(page);
    await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
    await noOverflow(page, `${path} at 320 px with 200 % text`);
    const lines = await page.getByRole("heading", { level: 1 }).evaluate((title) => [...title.parentElement!.children].map((word) => {
      const text = document.createRange();
      text.selectNodeContents(word);
      return text.getClientRects().length;
    }));
    expect(lines, path).toEqual([1, 1, 1, 1]);
  }
});
