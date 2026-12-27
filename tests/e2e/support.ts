// Helpers for the specs that do not depend on the long serial story in garderobe.spec.ts. Each spec makes its own account.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { createTranslator } from "use-intl/core";
import { LOCALE_LIST, type Locale } from "@/i18n/config";
import type { MessageKey } from "@/i18n/types";
import type { ItemCategory } from "@/lib/domain/types";
import { settled } from "../support/settled";
import { PHOTOS, testStack } from "./global-setup";

export type Person = { name: string; email: string; password: string };
export const file = (name: string) => `${PHOTOS}/${name}.jpg`;
type Values = Record<string, string | number>;
const translators = Object.fromEntries(LOCALE_LIST.map((locale) => [locale, createTranslator({ locale, messages: JSON.parse(readFileSync(`messages/${locale}.json`, "utf8")) })]));
/** The text of the app in a language, so that a test finds a button by what a person reads there. */
export const textIn = (locale: Locale) => (key: MessageKey, values?: Values): string => translators[locale](key, values);
/** The text in the language of the browser of this project. */
export const t = (key: MessageKey, values?: Values): string => textIn((test.info().project.use.locale ?? "de-DE").slice(0, 2) as Locale)(key, values);
/** Rows as the setup account. Only for test setup and for what the interface must not be able to show. */
export const sql = (query: string) => testStack().compose("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "${query}"`).trim();

/** A fresh person for one browser project, invited the way the app does it, but without a first account in the interface.
 * The address is short, so that it always fits on one line and a screenshot never depends on chance. */
export function person(tag: string): Person {
  return { name: `Person ${tag}`, email: `${randomBytes(6).toString("hex")}@garderobe.test`, password: "correct horse battery staple" };
}
/** Specs without the first account of garderobe.spec.ts close the setup, so that sign-in pages do not send them there. */
export const closeSetup = () => sql("UPDATE auth.setup_state SET consumed_at = coalesce(consumed_at, now())");
export async function join(page: Page, who: Person) {
  const token = randomBytes(32).toString("base64url");
  closeSetup();
  sql(`INSERT INTO auth.invitation (token_hash, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', now() + interval '1 hour')`);
  await page.goto(`/einladung#${token}`);
  await page.getByLabel(t("auth.name")).fill(who.name);
  await page.getByLabel(t("auth.email")).fill(who.email);
  await page.getByLabel(t("auth.password")).fill(who.password);
  await page.getByRole("button", { name: t("auth.createAccount") }).click();
  // The first account after a cold start of the app can take longer than the usual 5 seconds on a busy machine.
  await expect(page.getByRole("heading", { name: t("start.language.title") })).toBeVisible({ timeout: 20_000 });
  await passStart(page);
}
/** The three steps before the style questions, with nothing changed. */
export async function passStart(page: Page) {
  await expect(page.getByRole("heading", { name: t("start.language.title") })).toBeVisible();
  await page.getByRole("link", { name: t("common.next") }).click();
  await page.getByRole("button", { name: t("appearance.continueDefault") }).click();
  await page.getByRole("link", { name: t("start.ai.later") }).click();
  await expect(page.getByRole("heading", { name: t("styleProfile.steps.du.title") })).toBeVisible();
}
export async function signIn(page: Page, who: Person) {
  await page.goto("/anmelden");
  await page.getByLabel(t("auth.email")).fill(who.email);
  await page.getByLabel(t("auth.password"), { exact: true }).fill(who.password);
  await page.getByRole("button", { name: t("auth.signIn.submit") }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/anmelden"));
}
/** Puts the style questions off and waits for the page that follows. */
export async function skipQuestions(page: Page) {
  await page.getByRole("button", { name: t("styleProfile.wizard.later") }).click();
  await expect(page.getByRole("heading", { name: t("wardrobe.first.title") })).toBeVisible();
  await settled(page);
}
/** One photo through the normal upload, sorted into a category by the label of the category. */
export async function addPhoto(page: Page, name: string, category: ItemCategory) {
  const before = Number(sql("SELECT count(*) FROM app.items"));
  await page.goto("/schrank?neu=1");
  await settled(page);
  await page.getByTestId("photos").setInputFiles(file(name));
  await page.locator("label").filter({ hasText: new RegExp(`^${t(`vocabulary.categories.${category}`)}$`) }).first().click();
  await expect.poll(() => Number(sql("SELECT count(*) FROM app.items"))).toBe(before + 1);
  // The app refreshes the closet after the upload. Opening the next page before that is over breaks one of the two in WebKit.
  await page.getByRole("button", { name: t("common.done") }).click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await settled(page);
}
/** A person with the three garments of a first look, the style questions put off. */
export async function personWithLook(page: Page, tag: string) {
  const who = person(tag);
  await join(page, who);
  await skipQuestions(page);
  await addPhoto(page, "pullover-offwhite", "top");
  await addPhoto(page, "hose-dunkelblau", "pants");
  await addPhoto(page, "schuhe-schwarz", "shoes");
  return who;
}
/** Nothing reaches past the right edge, and the page itself does not scroll sideways. */
/** Everything about a garment that is needed less often is behind one button. */
export async function choose(page: Page, entry: string) {
  await page.getByRole("button", { name: /^(Mehr|More)$/ }).click();
  await page.getByRole("menuitem", { name: entry, exact: true }).click();
}
export async function noOverflow(page: Page, where: string) {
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
/** Opens the pages in a look without the way through the interface, which themes.spec.ts tests. */
export const wear = (who: Person, theme: string, mode: string) => sql(`UPDATE app.profiles SET theme_id = '${theme}', appearance_mode = '${mode}', theme_updated_at = now() WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${who.email}')`);
