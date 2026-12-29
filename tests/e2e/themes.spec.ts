// The look of the app: chosen during the setup, tried without saving, saved once, the same on every device and never shared between accounts.
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { settled } from "../support/settled";
import { fontsToPreload } from "@/themes/fonts";
import { THEME_IDS, THEMES, type ThemeId } from "@/themes/registry";
import { addPhoto, join, noOverflow, person, signIn, sql, t, textIn, wear, type Person } from "./support";
import { createHash, randomBytes } from "node:crypto";

test.describe.configure({ mode: "serial" });
const A = person("themes A"), B = person("themes B");
let mock: MockProvider;
let context: BrowserContext;
let page: Page;
/** Texts that a page uses but did not get. */
const missing: string[] = [];
test.beforeAll(async ({ browser }) => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0" });
  context = await browser.newContext();
  page = await context.newPage();
  page.on("console", (m) => { if (m.text().includes("MISSING_MESSAGE")) missing.push(m.text()); });
});
test.afterEach(() => { expect(missing).toEqual([]); });
test.afterAll(async () => { await Promise.all([mock?.close(), context?.close()]); });

const saved = (who: Person) => sql(`SELECT theme_id || '.' || appearance_mode FROM app.profiles p JOIN auth.\\"user\\" u ON u.id = p.user_id WHERE u.email = '${who.email}'`);
const looks = async (p: Page, theme: ThemeId, mode: string) => {
  await expect(p.locator("html")).toHaveAttribute("data-theme", theme);
  await expect(p.locator("html")).toHaveAttribute("data-mode", mode);
};
const choose = (p: Page, theme: ThemeId) => p.getByRole("radio", { name: THEMES[theme].name, exact: true }).check();
const chooseMode = (p: Page, mode: "light" | "dark" | "system") => p.getByRole("radio", { name: t(`appearance.mode.${mode}`), exact: true }).check();
const applyButton = (p: Page) => p.getByRole("button", { name: t("appearance.apply"), exact: true });
const background = (p: Page) => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
const rgb = (hex: string) => `rgb(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
/** Server Actions are the only way to save. A preview must not send one. */
function countSaves(p: Page) {
  const seen: string[] = [];
  p.on("request", (r) => { if (r.method() === "POST" && r.headers()["next-action"]) seen.push(r.url()); });
  return seen;
}
async function device(browser: Browser, who: Person) {
  const other = await browser.newContext();
  const p = await other.newPage();
  await signIn(p, who);
  return p;
}

test("a new account chooses its language, tries every look, starts with BLUSH and connects its AI", async () => {
  const token = randomBytes(32).toString("base64url");
  sql("UPDATE auth.setup_state SET consumed_at = coalesce(consumed_at, now())");
  sql(`INSERT INTO auth.invitation (token_hash, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', now() + interval '1 hour')`);
  await page.goto(`/einladung#${token}`);
  await page.getByLabel(t("auth.name")).fill(A.name);
  await page.getByLabel(t("auth.email")).fill(A.email);
  await page.getByLabel(t("auth.password")).fill(A.password);
  await page.getByRole("button", { name: t("auth.createAccount") }).click();
  await expect(page.getByRole("heading", { name: t("start.language.title") })).toBeVisible();
  await settled(page);
  await noOverflow(page, "language step");
  // The other language and back: the page follows, the step stays, and the account keeps the choice.
  const [here, there] = await page.locator("html").getAttribute("lang") === "de" ? ["de", "en"] as const : ["en", "de"] as const;
  for (const locale of [there, here]) {
    await page.getByRole("button", { name: { de: "Deutsch", en: "English" }[locale] }).click();
    await expect(page.getByRole("heading", { name: textIn(locale)("start.language.title") })).toBeVisible();
    expect(sql(`SELECT locale FROM app.profiles p JOIN auth.\\"user\\" u ON u.id = p.user_id WHERE u.email = '${A.email}'`)).toBe(locale);
  }
  await page.getByRole("link", { name: t("common.next") }).click();
  await expect(page.getByRole("heading", { name: t("start.design.title") })).toBeVisible();
  await settled(page);
  await looks(page, "noise", "dark");
  const saves = countSaves(page);
  for (const id of THEME_IDS) {
    await choose(page, id);
    await looks(page, id, THEMES[id].defaultMode);
    // The chosen card is in sight, and the page itself did not move sideways.
    await expect(page.locator(`[data-card="${id}"]`)).toBeInViewport({ ratio: 0.9 });
    expect(await page.evaluate(() => window.scrollX)).toBe(0);
  }
  for (const mode of ["light", "dark"] as const) {
    await chooseMode(page, mode);
    await looks(page, "chrome", mode);
    await expect.poll(() => background(page)).toBe(rgb(THEMES.chrome.previewColors[mode][0]));
  }
  expect(saves).toEqual([]);
  expect(saved(A)).toBe("noise.dark");
  await choose(page, "blush");
  await chooseMode(page, "light");
  await applyButton(page).click();
  await expect(page.getByRole("heading", { name: t("start.ai.title") })).toBeVisible();
  await looks(page, "blush", "light");
  expect(saved(A)).toBe("blush.light");
  expect(saves).toHaveLength(1);
  // Whoever stops here comes back to this step, not to the start.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: t("start.ai.title") })).toBeVisible();
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("test-key-themes-WXYZ");
  await page.getByLabel(t("settings.ai.visionModel")).fill("mock-vision");
  await page.getByLabel(t("settings.ai.textModel")).fill("mock-text");
  await page.getByRole("button", { name: t("settings.ai.test") }).click();
  await expect(page.getByText(t("settings.ai.works", { part: t("settings.ai.testVision") }))).toBeVisible();
  await page.getByRole("link", { name: t("common.next") }).click();
  await expect(page.getByRole("heading", { name: t("styleProfile.steps.du.title") })).toBeVisible();
  await looks(page, "blush", "light");
  await page.getByRole("button", { name: t("styleProfile.wizard.later") }).click();
  await expect(page.getByRole("heading", { name: t("wardrobe.first.title") })).toBeVisible();
  await looks(page, "blush", "light");
  // Whoever has chosen once is not asked again.
  await expect(page.getByText(t("today.themes.text"))).toHaveCount(0);
});

test("a preview in the settings is gone after cancelling, leaving or reloading, and only one save counts", async ({ browser }) => {
  const asked = mock.requests.length;
  await page.goto("/einstellungen");
  await page.getByRole("link", { name: t("appearance.title") }).click();
  await expect(page.getByRole("heading", { level: 1, name: t("appearance.title") })).toBeVisible();
  await settled(page);
  await choose(page, "chrome");
  await looks(page, "chrome", "dark");
  await page.getByRole("button", { name: t("appearance.cancel") }).click();
  await looks(page, "blush", "light");
  await expect(applyButton(page)).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "BLUSH", exact: true })).toBeFocused();
  await choose(page, "vogue");
  await looks(page, "vogue", "light");
  await page.reload();
  await looks(page, "blush", "light");
  await settled(page);
  await choose(page, "chrome");
  await page.goBack();
  await looks(page, "blush", "light");
  expect(saved(A)).toBe("blush.light");

  await page.goto("/einstellungen/erscheinungsbild");
  await settled(page);
  await choose(page, "earth");
  await applyButton(page).click();
  await expect(page.getByText(t("appearance.saveSuccess", { theme: "EARTH" }))).toBeVisible();
  await page.reload();
  await looks(page, "earth", "light");
  const second = await device(browser, A);
  await looks(second, "earth", "light");
  await second.context().close();
  expect(mock.requests.length, "a look never asks the AI").toBe(asked);
});

test("another account in the same browser keeps its own look", async ({ browser }) => {
  const other = await (await browser.newContext()).newPage();
  await join(other, B);
  await looks(other, "noise", "dark");
  await other.context().clearCookies({ name: /session/ });
  await signIn(other, A);
  await looks(other, "earth", "light");
  await other.context().clearCookies({ name: /session/ });
  // The page before the sign-in keeps the last look of this browser.
  await other.goto("/anmelden");
  await looks(other, "earth", "light");
  await signIn(other, B);
  await looks(other, "noise", "dark");
  expect(saved(B)).toBe("noise.dark");
  await other.context().close();
});

test("switching keeps what is on the page, and the newest of many quick choices wins", async () => {
  await page.goto("/einstellungen/erscheinungsbild");
  await settled(page);
  await page.getByRole("radio", { name: t("appearance.screens.profile"), exact: true }).check();
  const name = page.locator("[data-preview]").getByLabel(t("appearance.demo.name"));
  await name.fill("Robin");
  await page.evaluate(() => { (window as { same?: boolean }).same = true; });
  await expect(name).toBeInViewport();
  await page.evaluate((ids) => { for (const id of ids) document.querySelector<HTMLInputElement>(`input[type=radio][value="${id}"]`)!.click(); }, [...THEME_IDS, "pure"]);
  await looks(page, "pure", "system");
  await settled(page);
  await looks(page, "pure", "system");
  await expect(name).toHaveValue("Robin");
  expect(await page.evaluate(() => (window as { same?: boolean }).same)).toBe(true);
  await expect(name, "the page jumps").toBeInViewport();
});

test("the mode of the device counts in system mode, also when it changes", async () => {
  await chooseMode(page, "system");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expect.poll(() => background(page)).toBe(rgb(THEMES.pure.previewColors[colorScheme][0]));
  }
  await page.emulateMedia({ colorScheme: null });
});

test("a save that fails keeps the saved look, says so and works on the second try", async () => {
  await page.goto("/einstellungen/erscheinungsbild");
  await settled(page);
  await choose(page, "vogue");
  await page.route("**/einstellungen/erscheinungsbild", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
  await applyButton(page).click();
  await expect(page.getByText(t("appearance.saveError"))).toBeVisible();
  expect(saved(A)).toBe("earth.light");
  await page.unroute("**/einstellungen/erscheinungsbild");
  await page.getByRole("button", { name: t("common.tryAgain") }).click();
  await expect(page.getByText(t("appearance.saveSuccess", { theme: "VOGUE" }))).toBeVisible();
  expect(saved(A)).toBe("vogue.light");
});

test("another open tab follows, and the first byte already has the look", async () => {
  const tab = await context.newPage();
  await tab.goto("/schrank");
  await settled(tab);
  await looks(tab, "vogue", "light");
  await choose(page, "chrome");
  await looks(tab, "vogue", "light"); // a preview stays in its tab
  await applyButton(page).click();
  await looks(tab, "chrome", "dark");
  const html = await (await page.request.get("/schrank")).text();
  expect(html).toMatch(/<html[^>]*data-theme="chrome"[^>]*data-mode="dark"/);
  // The fonts of this theme start with the first HTML, those of the others do not.
  const fonts = [...html.split("</head>")[0].matchAll(/<link rel="preload" href="([^"]+woff2)"/g)].map((m) => m[1]);
  expect(fonts.sort()).toEqual(fontsToPreload("chrome").sort());
  await tab.close();
});

test("language and look do not touch each other", async () => {
  await page.goto("/einstellungen/erscheinungsbild");
  await settled(page);
  const other = t("common.next") === textIn("en")("common.next") ? "de" : "en";
  await page.goto("/einstellungen");
  await page.getByRole("button", { name: other === "de" ? "Deutsch" : "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", other);
  await looks(page, "chrome", "dark");
  await page.getByRole("button", { name: other === "de" ? "English" : "Deutsch" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("lang", other);
  expect(saved(A)).toBe("chrome.dark");
});

test("the preview works like the app and saves nothing", async () => {
  await page.goto("/einstellungen/erscheinungsbild");
  await settled(page);
  const saves = countSaves(page);
  const small = page.locator("[data-preview]");
  await small.getByRole("button", { name: t("navigation.closet") }).click();
  const heart = small.getByRole("button", { name: t("appearance.demo.favorite", { name: t("appearance.demo.pieces.cargo") }) });
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  await heart.click();
  await expect(heart).toHaveAttribute("aria-pressed", "true");
  const quick = small.getByRole("button", { name: t("appearance.demo.quick") });
  await quick.click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(quick).toBeFocused();
  await page.getByRole("button", { name: t("appearance.compare") }).click();
  await expect(page.locator("[data-theme][inert]")).toHaveCount(THEME_IDS.length);
  await page.reload();
  await settled(page);
  await small.getByRole("button", { name: t("navigation.closet") }).click();
  await expect(heart).toHaveAttribute("aria-pressed", "false");
  expect(saves).toEqual([]);
});

test("someone from before the themes sees one hint, and closing it is final", async ({ browser }) => {
  sql(`UPDATE app.profiles SET onboarding = 'later' WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${B.email}')`);
  const old = await device(browser, B);
  await addPhoto(old, "pullover-offwhite", "top");
  await addPhoto(old, "hose-dunkelblau", "pants");
  await addPhoto(old, "schuhe-schwarz", "shoes");
  sql(`UPDATE app.profiles SET theme_updated_at = NULL WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${B.email}')`);
  await old.goto("/");
  await expect(old.getByText(t("today.themes.text"))).toBeVisible();
  await settled(old);
  await old.getByRole("button", { name: t("today.themes.close") }).click();
  await expect(old.getByText(t("today.themes.text"))).toHaveCount(0);
  await expect.poll(() => sql(`SELECT theme_updated_at IS NOT NULL FROM app.profiles WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${B.email}')`)).toBe("t");
  await old.reload();
  await expect(old.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(old.getByText(t("today.themes.text"))).toHaveCount(0);
  await old.context().close();
});

test("without its font a page stays readable, and the offline page wears the look", async ({ browser }) => {
  wear(A, "earth", "dark");
  const bare = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  await bare.route("**/fonts/**", (route) => route.abort());
  await signIn(bare, A);
  await expect(bare.getByRole("heading", { level: 1 })).toBeVisible();
  await looks(bare, "earth", "dark");
  await bare.context().close();

  const p = await device(browser, A);
  await p.evaluate(() => navigator.serviceWorker.ready);
  await p.reload();
  await expect.poll(() => p.evaluate(async () => (await caches.match("/theme"))?.text())).toBe("earth.dark");
  await p.context().setOffline(true);
  await p.goto("/schrank").catch(() => {});
  await expect(p.getByRole("heading", { name: /^(No connection|Keine Verbindung)$/ })).toBeVisible();
  expect(await background(p)).toBe(rgb(THEMES.earth.previewColors.dark[0]));
  await p.context().close();
});
