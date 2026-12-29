// The ways a person cannot live without, in every browser of the pull request matrix: sign-in, AI setup, upload, rating, shop import.
import { expect, test, type Cookie, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { addPhoto, file, join, person, signIn, skipQuestions, sql, t, type Person } from "./support";

test.describe.configure({ mode: "serial" });
// page.route cannot see requests that the service worker answers (WebKit). Offline use is tested in garderobe.spec.ts and the smoke test.
test.use({ serviceWorkers: "block" });
let mock: MockProvider;
let who: Person;
// Sign-in is limited to 5 tries a minute per address. Only the first test signs in through the form, the others reuse its session.
let session: Cookie[] = [];
const resume = (page: Page) => page.context().addCookies(session);
test.beforeAll(async () => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0" });
  who = person(test.info().project.name);
});
test.afterAll(async () => { await mock?.close(); });

test("an invited person signs up, signs out and signs in again", async ({ page }) => {
  await join(page, who);
  await skipQuestions(page);
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page).toHaveURL(/anmelden/);
  await page.getByLabel(t("auth.email")).fill(who.email);
  await page.getByLabel(t("auth.password"), { exact: true }).fill("wrong password 123");
  await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await signIn(page, who);
  session = await page.context().cookies();
});

test("photos become garments and a first look", async ({ page }) => {
  await resume(page);
  await addPhoto(page, "pullover-offwhite", "top");
  await addPhoto(page, "hose-dunkelblau", "pants");
  await addPhoto(page, "schuhe-schwarz", "shoes");
  await page.goto("/");
  await expect(page.getByRole("list", { name: t("today.look.label") }).getByRole("listitem")).toHaveCount(3);
});

test("the own AI provider is set up, tested and its key stays hidden", async ({ page }) => {
  await resume(page);
  await page.goto("/einstellungen#ki");
  await settled(page); // WebKit can fill a field before React has taken over the page, and then React keeps the empty value
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("test-key-critical-WXYZ");
  await page.getByLabel(t("settings.ai.visionModel")).fill("mock-vision");
  await page.getByLabel(t("settings.ai.textModel")).fill("mock-text");
  await page.getByRole("button", { name: t("settings.ai.test") }).click();
  await expect(page.getByText(t("settings.ai.works", { part: t("settings.ai.testText") }))).toBeVisible();
  await expect(page.getByText(t("settings.ai.works", { part: t("settings.ai.testVision") }))).toBeVisible();
  await page.reload();
  await expect(page.getByText(t("settings.ai.keySetLast4", { last4: "WXYZ" }))).toBeVisible();
  expect(await page.content()).not.toContain("test-key-critical");
});

test("an outfit photo is rated", async ({ page }) => {
  await resume(page);
  await page.goto("/outfits/kritik");
  await page.locator("input[type=file]").setInputFiles(file("outfit"));
  await page.getByText(t("vocabulary.occasions.culture"), { exact: true }).click();
  await page.getByRole("button", { name: t("outfits.critique.send") }).click();
  await expect(page.getByRole("heading", { name: t("outfits.critique.forOccasion", { occasion: t("vocabulary.occasions.culture") }) })).toBeVisible({ timeout: 30_000 });
});

test("a shop link becomes a garment", async ({ page }) => {
  await resume(page);
  const picture = (await import("node:fs")).readFileSync(file("jacke")).toString("base64");
  await page.route("**/api/shop", (route) => route.fulfill({ json: { name: "Jacke Probe", brand: "Testshop", material: "Wolle", priceCents: 9900, color: "Grau", sku: "J-1", gtin: null, variants: [], pictures: [picture] } }));
  await page.goto("/schrank?neu=1");
  await settled(page);
  await page.getByRole("link", { name: t("wardrobe.list.link") }).click();
  const sheet = page.getByRole("dialog", { name: t("wardrobe.list.link") });
  await sheet.getByLabel(t("products.link.label")).fill("shop.example/jacke");
  await sheet.getByRole("button", { name: t("products.link.read") }).click();
  await expect(sheet.getByLabel(t("products.link.name"))).toHaveValue("Jacke Probe");
  await sheet.getByText(t("vocabulary.categories.outerwear"), { exact: true }).click();
  await sheet.getByRole("button", { name: t("products.link.save") }).click();
  await expect(sheet).toBeHidden();
  expect(sql(`SELECT count(*) FROM app.items i JOIN auth."user" u ON u.id = i.user_id WHERE u.email = '${who.email}' AND i.name = 'Jacke Probe'`)).toBe("1");
});
