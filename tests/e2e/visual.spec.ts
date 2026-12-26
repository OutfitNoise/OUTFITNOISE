// Screenshots of the main screens, compared with the baselines in tests/e2e/__screenshots__.
// Update only on purpose and give the reason in the pull request:  node ci/browser.mjs visual --update
import { expect, test, type Locator, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { file, personWithLook, signIn, t, type Person } from "./support";

test.describe.configure({ mode: "serial" });
let page: Page;
let who: Person;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage({ reducedMotion: "reduce" });
  who = await personWithLook(page, `visual ${test.info().project.name}`);
});
test.afterAll(async () => { await page?.close(); });

/** The whole page once fonts, pictures and animations are done. Only text that changes between runs is covered: today and the random e-mail address. */
async function shot(name: string, mask: Locator[] = []) {
  await settled(page);
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  await expect(page).toHaveScreenshot(`${name}.png`, { fullPage: true, mask: [page.getByText(/^(Mo|Di|Mi|Do|Fr|Sa|So|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\.?,? \d/), page.getByText(/@garderobe\.test/), ...mask] });
}

test("sign-in and its error", async () => {
  await page.context().clearCookies();
  await page.goto("/anmelden");
  await shot("anmelden");
  await page.getByLabel(t("auth.email")).fill(who.email);
  await page.getByLabel(t("auth.password"), { exact: true }).fill("wrong password 123");
  await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await shot("anmelden-fehler");
});

test("today, closet and a missing page", async () => {
  await signIn(page, who);
  await page.goto("/");
  await expect(page.getByRole("list", { name: t("today.look.label") }).getByRole("listitem")).toHaveCount(3);
  await shot("heute");
  await page.goto("/schrank");
  await expect(page.locator("[data-item]")).toHaveCount(3);
  await shot("closet");
  await page.goto("/gibt-es-nicht");
  await shot("nicht-gefunden");
});

test("style questions", async () => {
  await page.goto("/stil/fragen");
  await expect(page.getByRole("heading", { name: t("styleProfile.steps.du.title") })).toBeVisible();
  await shot("onboarding");
});

test("AI setup, rating and Noise AI without a provider", async () => {
  await page.goto("/einstellungen#ki");
  await expect(page.getByLabel(t("settings.ai.baseUrl"))).toBeVisible();
  await shot("ki-einrichtung");
  await page.goto("/outfits/kritik");
  await shot("outfitbewertung");
  await page.goto("/noise");
  await shot("noise-ai");
});

test("choosing a product from a shop page", async () => {
  const picture = (await import("node:fs")).readFileSync(file("jacke")).toString("base64");
  await page.route("**/api/shop", (route) => route.fulfill({ json: { name: "Jacke Probe", brand: "Testshop", material: "Wolle", priceCents: 9900, color: "Grau", sku: "J-1", gtin: null, variants: [{ color: "Grau", url: "https://shop.example/jacke" }, { color: "Blau", url: "https://shop.example/jacke?blau" }], pictures: [picture, picture] } }));
  await page.goto("/schrank?neu=1");
  await page.getByRole("link", { name: t("wardrobe.list.link") }).click();
  const sheet = page.getByRole("dialog", { name: t("wardrobe.list.link") });
  await sheet.getByLabel(t("products.link.label")).fill("shop.example/jacke");
  await sheet.getByRole("button", { name: t("products.link.read") }).click();
  await expect(sheet.getByLabel(t("products.link.name"))).toHaveValue("Jacke Probe");
  await settled(page);
  await expect(sheet).toHaveScreenshot("produktauswahl.png");
});
