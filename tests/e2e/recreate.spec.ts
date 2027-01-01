// A look from a picture, rebuilt from own pieces: every way in, looks that appear one by one, and what the person can do with them.
import { readFileSync } from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { settled } from "../support/settled";
import { file, noOverflow, personWithLook, sql, t } from "./support";

test.describe.configure({ mode: "serial" });
let mock: MockProvider;
let context: BrowserContext;
let page: Page;
let userId = "";
test.beforeAll(async ({ browser }) => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0", trickleMs: 400 });
  context = await browser.newContext();
  page = await context.newPage();
  const { email } = await personWithLook(page, "recreate");
  userId = sql(`SELECT id FROM auth.\\"user\\" WHERE email = '${email}'`);
  sql(`INSERT INTO app.items (user_id, category, layer, name) VALUES ('${userId}', 'top', 'base', 'Zweites Hemd'), ('${userId}', 'pants', NULL, 'Zweite Hose'), ('${userId}', 'shoes', NULL, 'Zweite Schuhe')`);
});
test.afterAll(async () => { await Promise.all([mock?.close(), context?.close()]); });

const button = (name: string | RegExp) => page.getByRole("button", { name, exact: true });
const result = () => page.getByRole("heading", { name: t("outfits.recreate.result") });
const choices = () => page.getByRole("group", { name: t("outfits.recreate.result") }).getByRole("button");
const line = (name: string) => page.getByRole("listitem").filter({ hasText: name });
const asked = () => mock.requests.filter((r) => /task\W+recreate/.test(JSON.stringify(r.body ?? ""))).length;
const open = async () => { await page.goto("/outfits/nachbauen"); await settled(page); };
const choose = async (name = "outfit") => {
  await page.getByTestId("look-picture").setInputFiles(file(name));
  await expect(page.getByAltText(t("outfits.recreate.picture"))).toBeVisible();
};
/** Inside the page, because in WebKit the service worker sends the requests and page.route does not see them. */
const fake = (address: string, answer: object) => page.evaluate(({ address, answer }) => {
  const online = window.fetch;
  window.fetch = async (input, init) => {
    if (!String(input).endsWith(address)) return online(input, init);
    Object.assign(window, { asked: init?.body });
    return Response.json(answer);
  };
}, { address, answer });

test("without an AI provider the page leads to the settings", async () => {
  await page.goto("/outfits");
  await settled(page);
  await page.getByRole("link", { name: t("metadata.recreate"), exact: true }).click();
  await expect(page).toHaveURL(/\/outfits\/nachbauen$/);
  await expect(page.getByTestId("look-picture")).toHaveCount(0);
  await page.getByRole("link", { name: t("noise.setUp") }).click();
  await expect(page).toHaveURL(/\/einstellungen#ki$/);
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("test-key-recreate-WXYZ");
  await page.getByLabel(t("settings.ai.visionModel")).fill("mock-vision");
  await page.getByLabel(t("settings.ai.textModel")).fill("mock-text");
  await page.locator("#ki").getByRole("button", { name: t("common.save"), exact: true }).click();
  await expect(page.locator("#ki").getByText(t("common.saved"))).toBeVisible();
});

test("the add menu leads to the picture, and the looks appear one after the other", async () => {
  await page.goto("/");
  await settled(page);
  await page.getByRole("navigation").getByRole("button", { name: t("navigation.add") }).click();
  await page.getByRole("dialog").getByRole("link", { name: t("navigation.addSheet.recreate") }).click();
  await expect(page).toHaveURL(/\/outfits\/nachbauen$/);
  await choose();
  await noOverflow(page, "the chosen picture");
  await expect(page.getByText("host.docker.internal:4010")).toBeVisible();
  expect(asked()).toBe(0);
  mock.setMode("trickle");
  await button(t("outfits.recreate.send")).click();
  await expect(page.getByText(t("outfits.recreate.takes"))).toBeVisible();
  // The provider writes slowly here, so the first look needs longer than the usual 5 seconds.
  await expect(result()).toBeFocused({ timeout: 20_000 });
  // The first look is complete on the screen while the second one is still being written.
  await expect(page.getByText(t("outfits.recreate.more"))).toBeVisible();
  await expect(page.getByRole("heading", { name: "Nah am Bild" })).toBeVisible();
  await expect(choices()).toHaveCount(2, { timeout: 20_000 });
  await expect(page.getByText(t("outfits.recreate.more"))).toBeHidden();
  expect(asked()).toBe(1);
  await expect(line("Heller Strickpullover")).toContainText(t("outfits.recreate.verdict.similar"));
  await expect(line("Silberne Kette")).toContainText(t("outfits.recreate.verdict.missing"));
  // Nobody can search for it here, because this provider has no product search.
  await expect(line("Silberne Kette").getByRole("button")).toHaveCount(0);
  await noOverflow(page, "the rebuilt look");
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
  await choices().nth(1).click();
  await expect(page.getByRole("heading", { name: "Etwas freier" })).toBeVisible();
  await expect(choices().nth(1)).toHaveAttribute("aria-pressed", "true");
});

test("the result waits while the person looks at other pages, and can be saved, opened in the builder and worn", async () => {
  await button(t("outfits.builder.save")).click();
  await expect(page.getByText(t("outfits.recreate.saved"))).toBeVisible();
  expect(sql(`SELECT title FROM app.outfits WHERE user_id = '${userId}'`)).toBe("Etwas freier");
  await page.getByRole("link", { name: t("outfits.recreate.open") }).click();
  await expect(page).toHaveURL(/\/outfits\/neu\?teile=/);
  await settled(page);
  await expect(button(t("outfits.builder.today"))).toBeEnabled();
  await page.goBack();
  await expect(result()).toBeVisible();
  await settled(page);
  expect(asked()).toBe(1);
  await button(t("outfits.builder.today")).click();
  await expect(page).toHaveURL(/\/$/);
  await settled(page);
  expect(sql(`SELECT cardinality(current_look) FROM app.day_plans WHERE user_id = '${userId}'`)).toBe("3");
});

test("a piece in the laundry is part of the look, but not for today", async () => {
  sql(`UPDATE app.items SET availability = 'laundry' WHERE user_id = '${userId}' AND category = 'pants'`);
  mock.setMode("ok");
  await open();
  await choose();
  await button(t("outfits.recreate.send")).click();
  await expect(result()).toBeVisible();
  await expect(line("Dunkelblaue Hose")).toContainText(/Wäsche|laundry/i);
  await expect(button(t("outfits.builder.today"))).toHaveCount(0);
  await expect(button(t("outfits.builder.save"))).toBeVisible();
  sql(`UPDATE app.items SET availability = 'available' WHERE user_id = '${userId}'`);
});

test("a look without shoes is shown as unfinished and can only go to the builder", async () => {
  sql(`UPDATE app.items SET category = 'accessory' WHERE user_id = '${userId}' AND category = 'shoes'`);
  await open();
  await choose();
  await button(t("outfits.recreate.send")).click();
  await expect(page.getByText(t("outfits.recreate.unfinished"))).toBeVisible();
  await expect(line("Rote Sneaker")).toContainText(t("outfits.recreate.noPiece"));
  await expect(button(t("outfits.builder.save"))).toHaveCount(0);
  await expect(page.getByRole("link", { name: t("outfits.recreate.open") })).toBeVisible();
  await noOverflow(page, "an unfinished look");
  sql(`UPDATE app.items SET category = 'shoes' WHERE user_id = '${userId}' AND category = 'accessory'`);
});

test("the person can stop, and hears why there is no look", async () => {
  await open();
  await choose();
  mock.setMode("slow");
  await button(t("outfits.recreate.send")).click();
  await button(t("common.cancel")).click();
  await expect(page.getByText(t("outfits.critique.aborted"))).toBeVisible();
  mock.setMode("ok");
  mock.setAnswer(() => ({ garments: [], looks: [] }));
  await button(t("outfits.recreate.send")).click();
  await expect(page.getByText(t("outfits.recreate.nothingSeen"))).toBeVisible();
  mock.setAnswer(null);
  mock.setMode("500");
  await button(t("outfits.recreate.send")).click();
  await expect(page.getByText(t("outfits.recreate.nothingSeen"))).toBeHidden();
  await expect(page.getByRole("alert")).toBeVisible();
  await noOverflow(page, "a failed request");
  mock.setMode("ok");
});

test("a link gives the picture, or says what helps when it has none", async () => {
  await open();
  const field = page.getByLabel(t("outfits.recreate.link"));
  await field.fill("kein link");
  await expect(page.getByText(t("outfits.recreate.linkInvalid"))).toBeVisible();
  await expect(button(t("outfits.recreate.linkRead"))).toBeDisabled();
  const finding = (pictures: string[]) => ({ name: "Pin", brand: null, material: null, priceCents: null, color: null, sku: null, gtin: null, variants: [], pictures });
  await fake("/api/shop", finding([]));
  await field.fill("pinterest.com/pin/1");
  await button(t("outfits.recreate.linkRead")).click();
  await expect(page.getByText(t("outfits.recreate.noPicture"))).toBeVisible();
  await fake("/api/shop", finding([readFileSync(file("outfit")).toString("base64")]));
  await field.fill("pinterest.com/pin/1");
  await button(t("outfits.recreate.linkRead")).click();
  await expect(page.getByAltText(t("outfits.recreate.picture"))).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { asked: string }).asked)).toBe(JSON.stringify({ url: "https://pinterest.com/pin/1", anyPage: true }));
  await button(t("outfits.recreate.send")).click();
  await expect(result()).toBeVisible();
});

test("a missing piece can be searched for, as something to buy", async () => {
  // Only providers with a product search offer it. The result is in memory, so the page is left and opened again without a reload.
  sql(`UPDATE app.ai_settings SET base_url = 'https://api.openai.com/v1', product_search = true WHERE user_id = '${userId}'`);
  await page.getByRole("link", { name: t("navigation.outfits"), exact: true }).first().click();
  await expect(page).toHaveURL(/\/outfits$/);
  await settled(page);
  await page.getByRole("link", { name: t("metadata.recreate"), exact: true }).click();
  await expect(result()).toBeVisible();
  await settled(page);
  await fake("/api/products/search", { id: "00000000-0000-4000-8000-000000000001", candidates: [{ url: "https://shop.example/kette", name: "Kette Anker", brand: null, color: "Silber", priceCents: 4900, host: "shop.example", picture: null, match: null, reason: null }] });
  await button(new RegExp(`^${t("outfits.recreate.search")}.*Silberne Kette$`)).click();
  const sheet = page.getByRole("dialog", { name: t("outfits.recreate.search") });
  await expect(sheet.getByLabel(t("products.search.what"))).toHaveValue("Silberne Kette");
  await sheet.getByRole("button", { name: t("products.search.start") }).click();
  await expect(sheet.getByText("Kette Anker")).toBeVisible();
  // There is nothing of the person's own to compare it with.
  await expect(sheet.getByText(t("products.search.uncompared"))).toHaveCount(0);
  expect(JSON.parse(await page.evaluate(() => (window as unknown as { asked: string }).asked))).toMatchObject({ query: "Silberne Kette", itemId: null, wanted: true });
  await noOverflow(page, "a search for a missing piece");
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});
