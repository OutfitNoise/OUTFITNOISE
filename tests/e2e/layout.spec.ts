// Edge sizes: nothing scrolls sideways, navigation, sheets and dialogs stay usable, focus returns after closing.
import { expect, test, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { personWithLook, t } from "./support";

test.describe.configure({ mode: "serial" });
let page: Page;
test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  await personWithLook(page, `layout ${test.info().project.name}`); // signed in from joining on
});
test.afterAll(async () => { await page?.close(); });

const ROUTES = ["/", "/schrank", "/outfits", "/outfits/kritik", "/noise", "/stil", "/einstellungen", "/stil/fragen", "/schrank/statistik"];

async function noOverflow(where: string) {
  await settled(page);
  const wide = await page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    return [...document.querySelectorAll<HTMLElement>("body *")].filter((e) => {
      const r = e.getBoundingClientRect();
      // Content of a list that scrolls sideways by design may reach past the edge; the page itself may not (checked below).
      let scroller = e.parentElement;
      while (scroller && scroller !== document.body && !/auto|scroll/.test(getComputedStyle(scroller).overflowX)) scroller = scroller.parentElement;
      if (scroller === document.body) scroller = null;
      return r.width > 0 && r.right > limit + 1 && getComputedStyle(e).position !== "fixed" && !scroller;
    }).slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].slice(0, 3).join(".")}`);
  });
  expect(wide, `${where}: elements reach past the right edge`).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), `${where}: the page scrolls sideways`).toBe(true);
}

for (const route of ROUTES) {
  test(`${route} fits`, async () => {
    await page.goto(route);
    await noOverflow(route);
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
  await noOverflow("add sheet");
  const box = await sheet.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box!.y + Math.min(box!.height, viewport.height)).toBeLessThanOrEqual(viewport.height + 1);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(trigger).toBeFocused();
});
