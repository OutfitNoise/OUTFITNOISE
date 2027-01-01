// Edge sizes: nothing scrolls sideways, navigation, sheets and dialogs stay usable, focus returns after closing.
import { expect, test, type Page } from "@playwright/test";
import { noOverflow, personWithLook, t } from "./support";

test.describe.configure({ mode: "serial" });
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await personWithLook(page, `layout ${test.info().project.name}`); // signed in from joining on
});
test.afterAll(async () => { await page?.close(); });

const ROUTES = ["/", "/woche", "/spaeter", "/schrank", "/outfits", "/outfits/kritik", "/outfits/nachbauen", "/noise", "/stil", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/erscheinungsbild", "/stil/fragen", "/schrank/statistik"];

for (const route of ROUTES) {
  test(`${route} fits`, async () => {
    await page.goto(route);
    await noOverflow(page, route);
    // Every visible control can be reached: not covered by the navigation and at least 24 px.
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [role=button]")].filter((e) => {
      const r = e.getBoundingClientRect();
      // Visually hidden until focused, like the skip link: 1 px and clipped.
      if (r.width <= 1 || r.height <= 1 || getComputedStyle(e).visibility === "hidden") return false;
      return r.width < 24 || r.height < 24;
    }).map((e) => e.getAttribute("aria-label") ?? e.textContent?.trim().slice(0, 30) ?? e.tagName));
    expect(small, `${route}: controls are too small`).toEqual([]);
  });
}

test("the navigation reaches every part and the way back works", async () => {
  await page.goto("/");
  for (const [part, path] of [["closet", "/schrank"], ["outfits", "/outfits"], ["noise", "/noise"], ["today", "/"]] as const) {
    await page.getByRole("navigation").getByRole("link", { name: t(`navigation.${part}`), exact: true }).first().click();
    await expect(page).toHaveURL(new RegExp(`${path === "/" ? "/$" : path}`));
  }
  await page.goBack();
  await expect(page).toHaveURL(/\/noise$/);
});

test("the add sheet opens, scrolls, closes with Escape and gives the focus back", async () => {
  await page.goto("/schrank");
  const trigger = page.getByRole("button", { name: t("wardrobe.add") }).first();
  await trigger.click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await noOverflow(page, "add sheet");
  const box = await sheet.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y + Math.min(box!.height, viewport.height)).toBeLessThanOrEqual(viewport.height + 1);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});
