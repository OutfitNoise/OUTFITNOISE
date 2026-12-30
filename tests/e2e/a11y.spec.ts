// Automated accessibility: axe on every screen, open dialogs and error states, plus keyboard use. Manual WCAG 2.2 AA checks: docs/development/ci-cd.md.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { personWithLook, signIn, t, type Person } from "./support";

test.describe.configure({ mode: "serial" });
let context: BrowserContext;
let page: Page;
let who: Person;
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext(); // axe refuses pages from browser.newPage()
  page = await context.newPage();
  who = await personWithLook(page, `a11y ${test.info().project.name}`);
});
test.afterAll(async () => { await context?.close(); });

/** Critical and serious findings block. Lower ones too: there is no accepted finding yet. */
async function axe(where: string) {
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${where}: ${v.impact} ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
}

test("pages without an account, with an error", async () => {
  await page.context().clearCookies();
  await page.goto("/anmelden");
  await axe("sign-in");
  await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
  await page.getByLabel(t("auth.email")).fill(who.email);
  await page.getByLabel(t("auth.password"), { exact: true }).fill("wrong password 123");
  await page.keyboard.press("Enter");
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  // The button turns from busy to ready a moment after the message. In between, its colours are no state a person reads.
  await expect(page.getByRole("button", { name: t("auth.signIn.submit") })).toBeEnabled();
  await axe("sign-in with an error");
  await page.goto("/passwort");
  await axe("forgotten password");
});

test("every screen of an account", async () => {
  await signIn(page, who);
  for (const route of ["/", "/woche", "/schrank", "/schrank/statistik", "/outfits", "/outfits/neu", "/outfits/kritik", "/noise", "/stil", "/stil/inspiration", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/erscheinungsbild", "/einstellungen/memory", "/stil/fragen", "/gibt-es-nicht"]) {
    await page.goto(route);
    await axe(route);
  }
  // Seven days with one shirt: looks, repetitions and every button of a day.
  await page.goto("/woche");
  await page.getByRole("button", { name: t("week.plan") }).click();
  await expect(page.getByText(t("week.state.planned"), { exact: true })).toHaveCount(7);
  await axe("a planned week");
  await page.getByRole("button", { name: t("week.swap") }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe("swapping days");
  await page.keyboard.press("Escape");
  await page.locator("li button[aria-haspopup=dialog]").first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe("occasion and note of a day");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: t("week.usual.set") }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe("the usual week");
  await page.getByRole("dialog").getByRole("combobox").first().click();
  await expect(page.locator("select:open")).toHaveCount(1);
  await axe("an open list");
  await page.goto("/einstellungen#ki");
  await page.locator("#ki").getByText(t("settings.ai.access.chatgpt"), { exact: true }).click();
  await axe("sign-in with a ChatGPT plan");
});

test("open dialogs and the garment detail", async () => {
  await page.goto("/schrank");
  await page.getByRole("button", { name: t("wardrobe.add") }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe("add sheet open");
  await page.keyboard.press("Escape");
  await page.locator("[data-item]").first().click();
  await axe("garment open");
  await page.getByRole("button", { name: t("wardrobe.detail.more"), exact: true }).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await axe("garment menu open");
});

test("the keyboard reaches the main navigation in a sensible order and shows the focus", async () => {
  await page.goto("/");
  const seen: string[] = [];
  for (let i = 0; i < 25 && seen.length < 5; i++) {
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      if (!e || e === document.body) return null;
      const style = getComputedStyle(e);
      return { name: e.getAttribute("aria-label") ?? e.textContent?.trim() ?? "", inNav: Boolean(e.closest("nav")), visible: style.outlineStyle !== "none" || style.boxShadow !== "none" };
    });
    expect(focus, "the focus disappears").not.toBeNull();
    expect(focus!.visible, `the focus on ${focus!.name} is not visible`).toBe(true);
    if (focus!.inNav) seen.push(focus!.name);
  }
  expect(seen.length).toBeGreaterThanOrEqual(4);
});
