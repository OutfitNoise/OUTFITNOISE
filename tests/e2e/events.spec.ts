// An event from the first question to the last: its look, a piece that is missing, another day, a look from "Outfits", and deleting.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { addDays } from "@/lib/domain/day";
import { settled } from "../support/settled";
import { noOverflow, personWithLook, sql, t } from "./support";

test.describe.configure({ mode: "serial" });
let context: BrowserContext;
let page: Page;
let userId = "";
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
  const { email } = await personWithLook(page, "events");
  userId = sql(`SELECT id FROM auth.\\"user\\" WHERE email = '${email}'`);
  sql(`INSERT INTO app.items (user_id, category, layer, name) SELECT '${userId}', 'top', 'base', 'Hemd ' || n FROM generate_series(1, 4) n`);
});
test.afterAll(() => context?.close());

const inDays = (count: number) => addDays(new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(new Date()), count);
const button = (name: string | RegExp, exact = true) => page.getByRole("button", { name, exact });
const title = () => page.getByRole("heading", { level: 1 });
const open = async (address: string) => { await page.goto(address); await settled(page); };
const reserved = () => page.getByRole("status").getByText(t("today.event.kept"));
const lookOf = (event: string) => sql(`SELECT array_to_string(current_look, ',') FROM app.day_plans WHERE user_id = '${userId}' AND event = '${event}'`).split(",").filter(Boolean);
const [wedding, gala] = ["Annas Hochzeit", "Gala"];
async function fill(name: string, ahead: number) {
  await page.getByLabel(t("events.form.name")).fill(name);
  await page.getByLabel(t("events.form.day"), { exact: true }).fill(inDays(ahead));
}

test("an event begins in the add menu and gets a look weeks ahead", async () => {
  await open("/");
  await page.getByRole("navigation").getByRole("button", { name: t("navigation.add") }).click();
  await page.getByRole("dialog").getByRole("link", { name: t("navigation.addSheet.event") }).click();
  await expect(page).toHaveURL(/\/spaeter\?neu=termin$/);
  const form = page.getByRole("dialog", { name: t("events.form.title") });
  await expect(form).toBeVisible();
  await fill(wedding, 40);
  await noOverflow(page, "the first event");
  await button(t("events.form.submit")).click();
  await page.waitForURL(new RegExp(`tag=${inDays(40)}`));
  await settled(page);
  await expect(title()).toHaveText(wedding);
  // Nobody knows the weather yet, so the page asks for it instead of guessing.
  await expect(button(t("today.askWeather"))).toBeVisible();
  await button(t("today.event.keep")).click();
  await expect(reserved()).toBeVisible();
  expect(lookOf(wedding).length).toBeGreaterThanOrEqual(3);
  // The form gave its place to the day, so the way back leads to the page before, not to the form.
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await settled(page);
  await page.getByRole("link", { name: t("today.ahead"), exact: true }).click();
  await expect(page.getByText(t("events.when", { days: 40 }))).toBeVisible();
  await expect(page.getByText(t("events.state.chosen"), { exact: true })).toBeVisible();
});

test("a piece in the laundry does not cost the event its look, and the app reminds in time", async () => {
  const look = lookOf(wedding);
  const [top] = sql(`SELECT id FROM app.items WHERE user_id = '${userId}' AND category = 'top' AND id = ANY('{${look.join()}}')`).split("\n");
  sql(`UPDATE app.items SET availability = 'laundry' WHERE id = '${top}'`);
  await open("/");
  await expect(page.getByRole("link", { name: t("today.event.open") })).toHaveCount(0);
  await open("/spaeter");
  await button(`${t("common.change")} ${wedding}`).click();
  const sheet = page.getByRole("dialog", { name: t("events.form.edit") });
  await sheet.getByLabel(t("events.form.day"), { exact: true }).fill(inDays(4));
  await sheet.getByRole("button", { name: t("common.save") }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByText(t("events.when", { days: 4 }))).toBeVisible();
  expect(lookOf(wedding)).toEqual(look);
  for (const address of ["/", "/woche"]) {
    await open(address);
    await expect(page.getByRole("link", { name: t("today.event.open") })).toBeVisible();
    await noOverflow(page, `a reminder on ${address}`);
  }
  await page.getByRole("link", { name: t("today.event.open") }).click();
  await expect(title()).toHaveText(wedding);
  await settled(page);
  await button(t("day.conflict.back")).click();
  await expect(button(t("day.conflict.back"))).toHaveCount(0);
  await expect(reserved()).toBeVisible();
  expect(sql(`SELECT availability FROM app.items WHERE id = '${top}'`)).toBe("available");
  await open("/");
  await expect(page.getByRole("link", { name: t("today.event.open") })).toHaveCount(0);
});

test("a look from the outfits is reserved for a new event, and the closet knows it", async () => {
  await open("/");
  await button(t("today.wear")).click();
  await expect(page.getByText(t("today.wornToday"))).toBeVisible();
  await open("/outfits");
  await page.getByRole("link", { name: t("outfits.list.event"), exact: true }).click();
  await expect(title()).toHaveText(t("events.choose.title"));
  await settled(page);
  await expect(button(`${t("events.choose.reserve")} ${wedding}`)).toBeVisible();
  await noOverflow(page, "choosing an event");
  await fill(gala, 4);
  await button(t("events.form.reserve")).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(wedding);
  await fill(gala, 12);
  await button(t("events.form.reserve")).click();
  await page.waitForURL(new RegExp(`tag=${inDays(12)}`));
  await expect(title()).toHaveText(gala);
  await expect(reserved()).toBeVisible();
  const look = lookOf(gala);
  const worn = sql(`SELECT o.item_id FROM app.wear_log w JOIN app.outfit_items o ON o.outfit_id = w.outfit_id WHERE w.user_id = '${userId}'`).split("\n");
  expect(look.sort()).toEqual(worn.sort());
  await open(`/schrank?teil=${look.find((id) => !lookOf(wedding).includes(id)) ?? look[0]}`);
  await expect(page.locator("aside").getByRole("link").filter({ hasText: /„|“/ })).toBeVisible();
});

test("a deleted event leaves the look of a day in this week", async () => {
  // Without a look there is nothing to choose an event for.
  await open("/termine");
  await expect(page).toHaveURL(/\/spaeter$/);
  for (const name of [gala, wedding]) {
    await button(`${t("common.delete")} ${name}`).click();
    await button(t("events.form.deleteFinal")).click();
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  }
  await expect(page.getByText(t("later.empty"))).toBeVisible();
  // Today was worn. The day in twelve days is out of reach without its event.
  expect(sql(`SELECT day FROM app.day_plans WHERE user_id = '${userId}' AND current_look IS NOT NULL ORDER BY 1`).split("\n")).toEqual([inDays(0), inDays(4)]);
});
