// The share menu of a phone sends a form to the installed app. Here a page sends the same form, and the real service worker answers it.
import { readFileSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { file, noOverflow, personWithLook, sql, t, type Person } from "./support";

test.describe.configure({ mode: "serial" });
let context: BrowserContext;
let page: Page;
let who: Person;
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
  who = await personWithLook(page, "share");
});
test.afterAll(async () => { await context?.close(); });

const pieces = () => Number(sql(`SELECT count(*) FROM app.items WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${who.email}')`));
const sheet = () => page.getByRole("dialog", { name: t("wardrobe.shared.title") });

/** Fills the form by the manifest, as the phone does, so that a wrong name there fails here. */
async function share(words: Record<string, string>, photos: string[] = []) {
  await page.goto("/outfits");
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await settled(page);
  await page.evaluate(async ({ words, photos }) => {
    const manifest = await (await fetch(document.querySelector<HTMLLinkElement>("link[rel=manifest]")!.href)).json();
    const { action, method, enctype, params } = manifest.share_target;
    const form = Object.assign(document.createElement("form"), { action, method, enctype });
    for (const [key, value] of Object.entries(words)) form.append(Object.assign(document.createElement("input"), { name: params[key], value }));
    const data = new DataTransfer();
    for (const [i, photo] of photos.entries()) data.items.add(new File([Uint8Array.from(atob(photo), (c) => c.charCodeAt(0))], `photo-${i}.jpg`, { type: "image/jpeg" }));
    const input = Object.assign(document.createElement("input"), { type: "file", name: params.files[0].name, multiple: true });
    input.files = data.files;
    if (photos.length) form.append(input);
    document.body.append(form);
    form.submit();
  }, { words, photos: photos.map((name) => readFileSync(file(name)).toString("base64")) });
  await page.waitForURL(/\/schrank\?neu=/);
}

test("the browser accepts the app for installation", async () => {
  const devtools = await context.newCDPSession(page);
  const { errors } = await devtools.send("Page.getAppManifest");
  expect(errors).toEqual([]);
  const { installabilityErrors } = await devtools.send("Page.getInstallabilityErrors");
  expect(installabilityErrors.filter((e) => e.errorId !== "in-incognito")).toEqual([]);
  const manifest = await (await page.request.get("/manifest.webmanifest?lang=de")).json();
  for (const { src } of [...manifest.icons, ...manifest.screenshots, ...manifest.shortcuts.flatMap((s: { icons: object[] }) => s.icons)]) expect((await page.request.get(src)).headers()["content-type"], src).toMatch(/^image\//);
});

test("a shared shop link waits in the form and is not read before the person says so", async () => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/shop")) asked.push(request.url()); });
  await share({ title: "Hemd", text: "Schau mal: https://shop.example/hemd." });
  await expect(page.getByLabel(t("products.link.label"))).toHaveValue("https://shop.example/hemd");
  await settled(page);
  expect(asked).toEqual([]);
});

test("a shared photo becomes a garment, and it never reaches the server before that", async () => {
  const before = pieces();
  const sent: string[] = [];
  page.on("request", (request) => { if (request.method() === "POST" && !request.url().endsWith("/teilen")) sent.push(new URL(request.url()).pathname); });
  await share({}, ["jacke"]);
  await expect(sheet().getByRole("img")).toBeVisible();
  await noOverflow(page, "shared photo");
  expect(sent).toEqual([]);
  await sheet().locator("label").filter({ hasText: new RegExp(`^${t("vocabulary.categories.outerwear")}$`) }).click();
  await expect.poll(pieces).toBe(before + 1);
  await sheet().getByRole("button", { name: t("common.done") }).click();
  await expect(sheet()).toBeHidden();
  const cached = await page.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(cached.filter((path) => /teilen|photo/.test(path))).toEqual([]);
});

test("several photos come as a list, and a second look finds nothing left over", async () => {
  await share({}, ["jacke", "pullover-offwhite"]);
  await expect(sheet().getByRole("listitem")).toHaveCount(2);
  await page.reload();
  await expect(sheet().getByText(t("wardrobe.shared.nothing"))).toBeVisible();
  await expect(sheet().getByTestId("photos")).toBeAttached();
});

test("with an AI provider, one photo can also be read as a whole outfit, rated or recreated", async () => {
  await page.goto("/einstellungen#ki");
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("test-key-share-WXYZ");
  await page.getByLabel(t("settings.ai.visionModel")).fill("mock-vision");
  await page.getByLabel(t("settings.ai.textModel")).fill("mock-text");
  await page.getByRole("button", { name: t("common.save"), exact: true }).click();
  await expect.poll(() => sql(`SELECT count(*) FROM app.ai_settings WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${who.email}')`)).toBe("1");
  await share({}, ["outfit"]);
  await noOverflow(page, "shared outfit photo");
  await page.screenshot({ path: ".data/e2e/share-choice.png" });
  await sheet().getByRole("button", { name: t("navigation.addSheet.scan") }).click();
  await expect(page.getByRole("dialog", { name: t("wardrobe.list.scan") }).getByAltText(t("products.scan.photo"))).toBeVisible();
  await share({}, ["outfit"]);
  await sheet().getByRole("button", { name: t("navigation.addSheet.rate") }).click();
  await expect(page).toHaveURL(/\/outfits\/kritik$/);
  await expect(page.getByAltText(t("products.scan.photo"))).toBeVisible();
  await share({}, ["outfit"]);
  await sheet().getByRole("button", { name: t("navigation.addSheet.recreate") }).click();
  await expect(page).toHaveURL(/\/outfits\/nachbauen$/);
  await expect(page.getByAltText(t("outfits.recreate.picture"))).toBeVisible();
  // A pin is shared as a link. It is no product, so it leads to the look without being read as one.
  const read: unknown[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/shop")) read.push(request.postDataJSON()); });
  await share({ text: "https://pin.example/look" });
  await noOverflow(page, "shared link with two ways");
  expect(read).toEqual([]);
  await page.getByRole("button", { name: t("products.link.recreate") }).click();
  await expect(page).toHaveURL(/\/outfits\/nachbauen$/);
  await expect(page.getByText(t("outfits.recreate.noPicture"))).toBeVisible({ timeout: 20_000 });
  expect(read).toEqual([{ url: "https://pin.example/look", anyPage: true }]);
});
