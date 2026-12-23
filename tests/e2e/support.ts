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
