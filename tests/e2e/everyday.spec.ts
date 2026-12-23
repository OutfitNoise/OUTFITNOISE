// What people do every day: open and correct one garment after the other, enter details before saving, choose models,
// describe an occasion in their own words and answer the style questions.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { settled } from "../support/settled";
import { file, noOverflow, personWithLook, sql, t } from "./support";

test.describe.configure({ mode: "serial" });
let mock: MockProvider;
let context: BrowserContext;
let page: Page;
let email = "";
test.beforeAll(async ({ browser }) => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0" });
  context = await browser.newContext();
  page = await context.newPage();
});
test.afterAll(async () => { await Promise.all([mock?.close(), context?.close()]); });

const mine = (select: string, table: string) => sql(`SELECT ${select} FROM app.${table} WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}') ORDER BY created_at DESC LIMIT 1`);
const garment = (n: number) => page.locator("[data-item]").nth(n);
const back = () => page.getByRole("button", { name: t("wardrobe.detail.back") });
const edit = () => page.getByRole("button", { name: t("wardrobe.detail.edit"), exact: true });
const save = () => page.getByRole("button", { name: t("common.save"), exact: true });

test("after a garment was edited and saved, the next ones still open", async () => {
  test.setTimeout(150_000);
  email = (await personWithLook(page, "everyday")).email;
  await page.goto("/schrank");
  await settled(page);
  for (const [round, how] of (["button", "browser", "button"] as const).entries()) {
    await garment(round).click();
    await edit().click();
    await page.locator("input[name=name]").fill(`Teil ${round}`);
    await save().click();
    await expect(edit()).toBeVisible();
    if (how === "button") await back().click();
    else await page.goBack();
    await expect(back()).toBeHidden();
    // The list may be sorted anew, any other garment has to open.
    for (const other of [0, 1, 2]) {
      await garment(other).click();
      await expect(back()).toBeVisible();
      await back().click();
      await expect(back()).toBeHidden();
    }
  }
});

test("details of a photo can be entered before it is saved, with every colour of a print", async () => {
  await page.goto("/schrank?neu=1");
  await settled(page);
  await page.getByTestId("photos").setInputFiles(file("jacke"));
  await page.getByRole("button", { name: t("wardrobe.photo.details") }).click();
  await expect(save()).toBeDisabled();
  await page.locator("input[name=name]").fill("Tourshirt");
  await page.locator("select[name=category]").selectOption("top");
  await page.getByLabel(t("wardrobe.form.fit")).selectOption("Boxy");
  const colors = page.getByRole("group", { name: t("wardrobe.colors.title") });
  const add = async (part: "color" | "secondaryColors" | "printColors", color: "black" | "white" | "red") => {
    const group = colors.getByRole("group", { name: t(`wardrobe.colors.${part}`), exact: true });
    await group.getByRole("button", { name: t("wardrobe.colors.add", { part: t(`wardrobe.colors.${part}`) }) }).click();
    await group.getByRole("button", { name: new RegExp(`^${t(`vocabulary.colors.${color}`)}$`, "i") }).click();
  };
  await add("color", "black");
  await add("secondaryColors", "white");
  await add("printColors", "red");
  await page.getByRole("combobox", { name: t("wardrobe.form.pattern") }).selectOption("striped");
  await noOverflow(page, "details before saving");
  await page.screenshot({ path: `.data/e2e/details-${test.info().project.name}.png`, fullPage: true });
  await save().click();
  await expect(page.getByRole("link", { name: t("wardrobe.photo.view") })).toBeVisible();
  expect(mine("concat_ws('|', name, category, fit, color_name, secondary_colors->0->>'name', print_colors->0->>'name', pattern)", "items")).toBe("Tourshirt|top|Boxy|black|white|red|striped");
  await page.getByRole("link", { name: t("wardrobe.photo.view") }).click();
  await expect(page.getByRole("heading", { name: "Tourshirt" })).toBeVisible();
  await expect(page.getByText(t("wardrobe.colors.printColors"))).toBeVisible();
});

test("models are chosen from a plain list, and another one can still be typed", async () => {
  await page.goto("/einstellungen");
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByLabel(t("settings.ai.apiKey")).fill("words-instead-of-a-key");
  await page.getByRole("button", { name: t("settings.ai.models") }).click();
  const vision = page.getByRole("combobox", { name: t("settings.ai.visionModel") });
  await vision.selectOption("mock-vision");
  const text = page.getByRole("combobox", { name: t("settings.ai.textModel") });
  await text.selectOption({ label: t("settings.ai.otherModel") });
  await page.getByLabel(t("common.ownWord", { label: t("settings.ai.textModel") })).fill("mock-text");
  await page.locator("#ki").getByRole("button", { name: t("common.save"), exact: true }).click();
  await expect(page.locator("#ki").getByText(t("common.saved"))).toBeVisible();
  expect(sql(`SELECT vision_model || '|' || text_model FROM app.ai_settings WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`)).toBe("mock-vision|mock-text");
});

test("an outfit is rated for an occasion in the person's own words", async () => {
  await page.goto("/outfits/kritik");
  await settled(page);
  await page.locator("input[type=file]").setInputFiles(file("outfit"));
  await page.getByText(t("outfits.critique.own"), { exact: true }).click();
  const send = page.getByRole("button", { name: t("outfits.critique.send") });
  await expect(send).toBeDisabled();
  await page.getByLabel(t("outfits.critique.ownLabel")).fill("Metalcore-Konzert");
  await page.getByLabel(t("outfits.critique.note")).fill("Danach mit Freunden in eine Bar");
  await send.click();
  await expect(page.getByRole("heading", { name: t("outfits.critique.forOccasion", { occasion: "Metalcore-Konzert" }) })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Danach mit Freunden in eine Bar").first()).toBeVisible();
});

test("a comparison that loses the connection leaves the rating on the screen", async () => {
  await page.goto("/outfits/kritik");
  await settled(page);
  // Inside the page, because in WebKit the service worker sends the requests and page.route does not see them.
  await page.evaluate(() => {
    const online = window.fetch;
    const lost = new Promise((resolve) => window.addEventListener("test:lost", resolve, { once: true }));
    let offline = false;
    window.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.endsWith("/compare")) { await lost; offline = true; }
      if (offline) throw new TypeError("Load failed");
      return online(input, init);
    };
  });
  await page.locator("input[type=file]").setInputFiles(file("outfit"));
  await page.getByText(t("outfits.critique.own"), { exact: true }).click();
  await page.getByLabel(t("outfits.critique.ownLabel")).fill("Flohmarkt");
  await page.getByRole("button", { name: t("outfits.critique.send") }).click();
  const heading = page.getByRole("heading", { name: t("outfits.critique.forOccasion", { occasion: "Flohmarkt" }) });
  await expect(heading).toBeVisible({ timeout: 30_000 });
  // From here on the server is out of reach. A refresh would fail and make Next.js load the whole page again.
  let loads = 0;
  page.on("domcontentloaded", () => { loads += 1; });
  await page.evaluate(() => window.dispatchEvent(new Event("test:lost")));
  await expect(page.getByText(t("outfits.critique.compareFailed"))).toBeVisible();
  await settled(page);
  expect(loads).toBe(0);
  await expect(heading).toBeVisible();
});

test("the style questions keep upper and lower body apart and say how many answers count", async () => {
  await page.goto("/stil/fragen?schritt=schnitt");
  await settled(page);
  const [top, bottom] = [t("styleProfile.questions.fitsTop.label"), t("styleProfile.questions.fitsBottom.label")].map((name) => page.getByRole("group", { name, exact: true }));
  await expect(top.getByText(t("styleProfile.input.several"))).toBeVisible();
  await top.getByRole("button", { name: "Oversized", exact: true }).click();
  await bottom.getByRole("button", { name: "Straight", exact: true }).click();
  await bottom.getByRole("button", { name: "Relaxed", exact: true }).click();
  await expect(bottom.getByRole("button", { name: /^Straight/ })).toHaveAttribute("aria-pressed", "true");
  await noOverflow(page, "fit questions");
  await page.screenshot({ path: `.data/e2e/fits-${test.info().project.name}.png`, fullPage: true });
  await expect.poll(() => sql(`SELECT (style->'fitsTop')::text || (style->'fitsBottom')::text FROM app.profiles WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`)).toBe('{"Oversized": "like"}{"Relaxed": "like", "Straight": "like"}');
});
