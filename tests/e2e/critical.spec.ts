// The ways a person cannot live without, in every browser of the pull request matrix: sign-in, AI setup, upload, rating, shop import.
import { expect, test, type Cookie, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { addPhoto, file, join, person, signIn, sql, type Person } from "./support";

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
  await page.getByRole("button", { name: "Später" }).click();
  await expect(page.getByRole("heading", { name: "Fotografiere ein Teil, das du gern trägst" })).toBeVisible();
  await page.context().clearCookies();
  await page.goto("/");
  await expect(page).toHaveURL(/anmelden/);
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel("Passwort", { exact: true }).fill("wrong password 123");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await signIn(page, who);
  session = await page.context().cookies();
});

test("photos become garments and a first look", async ({ page }) => {
  await resume(page);
  await addPhoto(page, "pullover-offwhite", /^Oberteil$/);
  await addPhoto(page, "hose-dunkelblau", /^Hose$/);
  await addPhoto(page, "schuhe-schwarz", /^Schuhe$/);
  await page.goto("/");
  await expect(page.getByRole("list", { name: "Dein Look" }).getByRole("listitem")).toHaveCount(3);
});

test("the own AI provider is set up, tested and its key stays hidden", async ({ page }) => {
  await resume(page);
  await page.goto("/einstellungen");
  await settled(page); // WebKit can fill a field before React has taken over the page, and then React keeps the empty value
  await page.getByLabel("Base-URL").fill("http://host.docker.internal:4010/v1");
  await page.getByLabel(/^API-Key/).fill("test-key-critical-WXYZ");
  await page.getByLabel("Modell für Bilder").fill("mock-vision");
  await page.getByLabel(/^Modell für Text/).fill("mock-text");
  await page.getByRole("button", { name: "Verbindung testen" }).click();
  await expect(page.getByText("Text: funktioniert.")).toBeVisible();
  await expect(page.getByText("Bild: funktioniert.")).toBeVisible();
  await page.reload();
  await expect(page.getByText(/Gesetzt, endet auf WXYZ/)).toBeVisible();
  expect(await page.content()).not.toContain("test-key-critical");
});

test("an outfit photo is rated", async ({ page }) => {
  await resume(page);
  await page.goto("/outfits/kritik");
  await page.locator("input[type=file]").setInputFiles(file("outfit"));
  await page.getByText("Ausstellung", { exact: true }).click();
  await page.getByRole("button", { name: "Senden und beurteilen" }).click();
  await expect(page.getByRole("heading", { name: "Für: Ausstellung" })).toBeVisible({ timeout: 30_000 });
});

test("a shop link becomes a garment", async ({ page }) => {
  await resume(page);
  const picture = (await import("node:fs")).readFileSync(file("jacke")).toString("base64");
  await page.route("**/api/shop", (route) => route.fulfill({ json: { name: "Jacke Probe", brand: "Testshop", material: "Wolle", priceCents: 9900, color: "Grau", sku: "J-1", gtin: null, variants: [], pictures: [picture] } }));
  await page.goto("/schrank?neu=1");
  await settled(page);
  await page.getByRole("link", { name: /Teil aus einem Shop-Link/ }).click();
  const sheet = page.getByRole("dialog", { name: "Teil aus einem Shop-Link" });
  await sheet.getByLabel("Link zur Produktseite").fill("shop.example/jacke");
  await sheet.getByRole("button", { name: "Produkt lesen" }).click();
  await expect(sheet.getByLabel("Name")).toHaveValue("Jacke Probe");
  await sheet.getByText("Jacke", { exact: true }).click();
  await sheet.getByRole("button", { name: "Teil speichern" }).click();
  await expect(sheet).toBeHidden();
  expect(sql(`SELECT count(*) FROM app.items i JOIN auth."user" u ON u.id = i.user_id WHERE u.email = '${who.email}' AND i.name = 'Jacke Probe'`)).toBe("1");
});
