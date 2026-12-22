// Automated accessibility: axe on every screen, open dialogs and error states, plus keyboard use. Manual WCAG 2.2 AA checks: docs/ci.md.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { personWithLook, signIn, type Person } from "./support";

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
  await axe("Anmelden");
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel("Passwort", { exact: true }).fill("wrong password 123");
  await page.keyboard.press("Enter");
  await expect(page.locator("form").getByRole("alert")).toBeVisible();
  await axe("Anmelden mit Fehler");
  await page.goto("/passwort");
  await axe("Passwort vergessen");
});

test("every screen of an account", async () => {
  await signIn(page, who);
  for (const route of ["/", "/schrank", "/schrank/statistik", "/outfits", "/outfits/neu", "/outfits/kritik", "/noise", "/stil", "/stil/inspiration", "/einstellungen", "/einstellungen/memory", "/stil/fragen", "/gibt-es-nicht"]) {
    await page.goto(route);
    await axe(route);
  }
});

test("open dialogs and the garment detail", async () => {
  await page.goto("/schrank");
  await page.getByRole("button", { name: "Hinzufügen" }).first().click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await axe("Hinzufügen geöffnet");
  await page.keyboard.press("Escape");
  await page.locator("[data-item]").first().click();
  await axe("Teil geöffnet");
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
    expect(focus, "Der Fokus verschwindet").not.toBeNull();
    expect(focus!.visible, `Fokus auf ${focus!.name} ist nicht sichtbar`).toBe(true);
    if (focus!.inNav) seen.push(focus!.name);
  }
  expect(seen.length).toBeGreaterThanOrEqual(4);
});
