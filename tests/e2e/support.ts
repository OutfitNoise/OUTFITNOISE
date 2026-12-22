// Helpers for the specs that do not depend on the long serial story in garderobe.spec.ts. Each spec makes its own account.
import { createHash, randomBytes } from "node:crypto";
import { expect, type Page } from "@playwright/test";
import { testStack } from "./global-setup";

export type Person = { name: string; email: string; password: string };
export const file = (name: string) => `.data/e2e/${name}.jpg`;
/** Rows as the setup account. Only for test setup and for what the interface must not be able to show. */
export const sql = (query: string) => testStack().compose("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "${query}"`).trim();

/** A fresh person for one browser project, invited the way the app does it, but without a first account in the interface. */
export function person(tag: string): Person {
  return { name: `Person ${tag}`, email: `${tag.toLowerCase().replace(/[^a-z0-9]/g, "-")}-${randomBytes(3).toString("hex")}@garderobe.test`, password: "correct horse battery staple" };
}
export async function join(page: Page, who: Person) {
  const token = randomBytes(32).toString("base64url");
  // Specs without the first account of garderobe.spec.ts close the setup, so that sign-in pages do not send them there.
  sql("UPDATE auth.setup_state SET consumed_at = coalesce(consumed_at, now())");
  sql(`INSERT INTO auth.invitation (token_hash, expires_at) VALUES ('${createHash("sha256").update(token).digest("hex")}', now() + interval '1 hour')`);
  await page.goto(`/einladung#${token}`);
  await page.getByLabel("Wie sollen wir dich nennen?").fill(who.name);
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel(/^Passwort/).fill(who.password);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
  await expect(page.getByRole("heading", { name: "Über dich" })).toBeVisible();
}
export async function signIn(page: Page, who: Person) {
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel("Passwort", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/anmelden"));
}
/** One photo through the normal upload, sorted into a category by its visible label. */
export async function addPhoto(page: Page, name: string, category: RegExp) {
  const before = Number(sql("SELECT count(*) FROM app.items"));
  await page.goto("/schrank?neu=1");
  await page.getByTestId("photos").setInputFiles(file(name));
  await page.locator("label").filter({ hasText: category }).first().click();
  await expect.poll(() => Number(sql("SELECT count(*) FROM app.items"))).toBe(before + 1);
}
/** A person with the three garments of a first look, the style questions put off. */
export async function personWithLook(page: Page, tag: string) {
  const who = person(tag);
  await join(page, who);
  await page.getByRole("button", { name: "Später" }).click();
  await addPhoto(page, "pullover-offwhite", /^Oberteil$/);
  await addPhoto(page, "hose-dunkelblau", /^Hose$/);
  await addPhoto(page, "schuhe-schwarz", /^Schuhe$/);
  return who;
}
