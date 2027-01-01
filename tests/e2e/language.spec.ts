// Two languages for one app: the browser decides first, the person after that. Changing the language loses nothing.
import { expect, test, type Page } from "@playwright/test";
import { LOCALE_LIST, type Locale } from "@/i18n/config";
import { settled } from "../support/settled";
import { closeSetup, join, person, personWithLook, signIn, skipQuestions, textIn } from "./support";

const [en, de] = [textIn("en"), textIn("de")];
const lang = (page: Page) => page.locator("html").getAttribute("lang");
/** Through the button that names the current language. */
async function switchTo(page: Page, from: Locale, to: Locale) {
  const names = { en: "English", de: "Deutsch" };
  await page.getByRole("button", { name: textIn(from)("common.language.current", { language: names[from] }) }).click();
  await page.getByRole("dialog").getByRole("button", { name: names[to] }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.locator("html")).toHaveAttribute("lang", to);
}

test.beforeAll(() => { closeSetup(); });

test("before signing in, the choice changes the page, keeps the input and stays", async ({ page }) => {
  const failures: string[] = [];
  page.on("pageerror", (error) => failures.push(error.message));
  page.on("console", (message) => { if (/hydrat/i.test(message.text())) failures.push(message.text()); });
  await page.goto("/anmelden");
  expect(await lang(page)).toBe("en");
  await expect(page.getByRole("heading", { name: en("auth.signIn.title") })).toBeVisible();
  await settled(page);
  await page.getByLabel(en("auth.email")).fill("someone@garderobe.test");
  await switchTo(page, "en", "de");
  await expect(page.getByRole("heading", { name: de("auth.signIn.title") })).toBeVisible();
  await expect(page.getByLabel(de("auth.email"))).toHaveValue("someone@garderobe.test");
  await expect(page).toHaveURL(/\/anmelden$/);
  await page.reload();
  expect(await lang(page)).toBe("de");
  expect(failures).toEqual([]);
});

test("without a connection, the offline page speaks the language of the last page", async ({ page, context }) => {
  await page.goto("/anmelden");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // from here on the service worker answers
  for (const [locale, title] of [["en", "No connection"], ["de", "Keine Verbindung"]] as const) {
    if (locale === "de") await switchTo(page, "en", "de");
    await expect.poll(() => page.evaluate(async () => (await caches.match("/locale"))?.text())).toBe(locale);
    await context.setOffline(true);
    await page.goto("/anmelden").catch(() => {});
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await context.setOffline(false);
    await page.goto("/anmelden");
  }
});

test("in the style questions, step, answers and session stay", async ({ page }) => {
  await join(page, person("language questions"));
  await settled(page);
  await page.getByLabel(en("styleProfile.questions.displayName.label")).fill("Robin");
  await page.getByRole("button", { name: en("common.next") }).click();
  await expect(page.getByRole("heading", { name: en("styleProfile.steps.stil.title") })).toBeVisible();
  const [address, session] = [page.url(), (await page.context().cookies()).find((c) => c.name.includes("session"))?.value];
  expect(session).toBeTruthy();
  await switchTo(page, "en", "de");
  await expect(page.getByRole("heading", { name: de("styleProfile.steps.stil.title") })).toBeVisible();
  expect(page.url()).toBe(address);
  expect((await page.context().cookies()).find((c) => c.name.includes("session"))?.value).toBe(session);
  await page.getByRole("button", { name: de("common.back") }).click();
  await expect(page.getByLabel(de("styleProfile.questions.displayName.label"))).toHaveValue("Robin");
});

test("in the settings, unsaved input stays and the account remembers the language on another device", async ({ page, browser }) => {
  const who = person("language settings");
  await join(page, who);
  await skipQuestions(page);
  await page.goto("/einstellungen");
  await settled(page);
  await page.getByRole("tab", { name: en("settings.tabs.ai") }).click();
  await page.getByLabel(en("settings.ai.baseUrl")).fill("https://unsaved.example/v1");
  await page.getByRole("tab", { name: en("settings.tabs.general") }).click();
  await page.locator("#sprache").getByRole("button", { name: "Deutsch" }).click();
  await expect(page.getByRole("heading", { name: de("settings.regional.title") })).toBeVisible();
  await page.getByRole("tab", { name: de("settings.tabs.ai") }).click();
  await expect(page).toHaveURL(/#ki$/);
  await expect(page.getByLabel(de("settings.ai.baseUrl"))).toHaveValue("https://unsaved.example/v1");
  const other = await browser.newContext({ locale: "en-GB" });
  const device = await other.newPage();
  await signIn(device, who);
  await expect(device.locator("html")).toHaveAttribute("lang", "de");
  await other.close();
});

test("every screen speaks one language and shows no bare key", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (/MISSING_MESSAGE|hydrat/i.test(message.text())) errors.push(message.text()); });
  await personWithLook(page, "language screens");
  const key = /\b(aiErrors|appearance|auth|common|day|errors|feedback|learned|look|metadata|navigation|noise|outfits|products|rating|settings|start|styleProfile|themes|today|vocabulary|wardrobe)\.[a-z]\w+/;
  for (const locale of LOCALE_LIST) {
    if (locale !== "en") {
      await page.goto("/einstellungen");
      await page.locator("#sprache").getByRole("button", { name: "Deutsch" }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
    }
    for (const route of ["/", "/schrank", "one garment", "/schrank/statistik", "/outfits", "/outfits/neu", "/outfits/kritik", "/outfits/nachbauen", "/noise", "/stil", "/stil/inspiration", "/stil/fragen", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/memory", "/einstellungen/erscheinungsbild", "/gibt-es-nicht"]) {
      if (route === "one garment") await page.locator("[data-item]").first().click();
      else await page.goto(route);
      await settled(page);
      expect(await lang(page), route).toBe(locale);
      // What a person reads and what a screen reader says.
      const text = await page.evaluate(() => [document.title, document.body.innerText, ...[...document.querySelectorAll("[aria-label], [alt], [placeholder]")].map((e) => `${e.getAttribute("aria-label") ?? ""} ${e.getAttribute("alt") ?? ""} ${e.getAttribute("placeholder") ?? ""}`)].join("\n"));
      expect(text.match(key)?.[0], `${route} in ${locale} shows a key`).toBeUndefined();
      // The names of the photos are the person's own and stay German; umlauts and small words tell the rest.
      if (locale === "en") expect(text.match(/\b(und|oder|nicht|dein|deine|für|mit|noch)\b/i)?.[0], `${route} shows German in English`).toBeUndefined();
      else expect(text.match(/\b(your|and|the|with|not yet)\b/i)?.[0], `${route} shows English in German`).toBeUndefined();
    }
  }
  expect(errors).toEqual([]);
});
