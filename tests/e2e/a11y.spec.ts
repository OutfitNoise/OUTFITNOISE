// Automated accessibility: axe on every screen, open dialogs and error states, plus keyboard use. Manual WCAG 2.2 AA checks: docs/development/ci-cd.md.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { personWithLook, signIn, sql, t, type Person } from "./support";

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
  for (const route of ["/", "/woche", "/spaeter", "/spaeter?neu=termin", "/spaeter?neu=reise", "/schrank", "/schrank/statistik", "/outfits", "/outfits/neu", "/outfits/kritik", "/outfits/nachbauen", "/noise", "/stil", "/stil/inspiration", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/erscheinungsbild", "/einstellungen/memory", "/stil/fragen", "/gibt-es-nicht"]) {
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

test("a trip with its looks, the packing list and every dialog", async () => {
  const [trip] = sql(`INSERT INTO app.trips (user_id, place, latitude, longitude, first_day, last_day, bag, occasion, weather_at) SELECT id, 'Lissabon', 38.72, -9.14, current_date + 8, current_date + 10, 'cabin', 'casual', now() FROM auth.\\"user\\" WHERE email = '${who.email}' RETURNING id`).split("\n");
  await page.goto("/spaeter");
  await axe("a list with a trip");
  await page.goto(`/reisen/${trip}`);
  await page.getByRole("button", { name: t("trips.fill"), exact: true }).click();
  await expect(page.getByText(t("week.state.planned"), { exact: true })).toHaveCount(3);
  await axe("a planned trip");
  const list = page.getByRole("button", { name: t("trips.view.list"), exact: true });
  if (await list.isVisible()) await list.click();
  await axe("a packing list");
  for (const [button, where] of [["trips.list.addPiece", "choosing pieces"], ["common.change", "changing a trip"], ["common.delete", "deleting a trip"]] as const) {
    await page.getByRole("button", { name: t(button), exact: true }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await axe(where);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
});

test("an event soon with a piece in the laundry: the reminder, the list, its dialogs and the page of the day", async () => {
  sql(`INSERT INTO app.day_plans (user_id, day, occasion, event, current_look) SELECT u.id, current_date + 4, 'celebration', 'Hochzeit', (SELECT array_agg(id) FROM app.items WHERE user_id = u.id) FROM auth.\\"user\\" u WHERE email = '${who.email}' ON CONFLICT (user_id, day) DO UPDATE SET occasion = excluded.occasion, event = excluded.event, current_look = excluded.current_look`);
  sql(`UPDATE app.items SET availability = 'laundry' WHERE id = (SELECT i.id FROM app.items i JOIN auth.\\"user\\" u ON u.id = i.user_id WHERE u.email = '${who.email}' AND category = 'top' LIMIT 1)`);
  await page.goto("/");
  await expect(page.getByRole("link", { name: t("today.event.open") })).toBeVisible();
  await axe("a reminder of an event");
  await page.goto("/spaeter");
  await axe("a list with a trip and an event");
  for (const [button, where] of [["common.change", "changing an event"], ["common.delete", "deleting an event"]] as const) {
    await page.getByRole("button", { name: `${t(button)} Hochzeit`, exact: true }).click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await axe(where);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
  await page.getByRole("link", { name: "Hochzeit", exact: true }).click();
  await expect(page.getByRole("button", { name: t("day.conflict.back") })).toBeVisible();
  await axe("the day of an event");
  await page.goto(`/termine?teile=${sql(`SELECT i.id FROM app.items i JOIN auth.\\"user\\" u ON u.id = i.user_id WHERE u.email = '${who.email}' LIMIT 1`)}`);
  await axe("choosing an event for a look");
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
