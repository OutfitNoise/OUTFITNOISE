// What people do every day: open and correct one garment after the other, enter details before saving, choose models,
// describe an occasion in their own words and answer the style questions.
import { copyFileSync, readFileSync, rmSync } from "node:fs";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { startMockChatGpt } from "../support/mock-chatgpt";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { settled } from "../support/settled";
import { addPhoto, choose, file, noOverflow, personWithLook, sql, t } from "./support";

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
const save = () => page.getByRole("button", { name: t("common.save"), exact: true });

test("after a garment was edited and saved, the next ones still open", async () => {
  test.setTimeout(150_000);
  email = (await personWithLook(page, "everyday")).email;
  await page.goto("/schrank");
  await settled(page);
  for (const [round, how] of (["button", "browser", "button"] as const).entries()) {
    await garment(round).click();
    await choose(page, t("wardrobe.detail.edit"));
    await page.locator("input[name=name]").fill(`Teil ${round}`);
    await save().click();
    await expect(page.getByRole("link", { name: t("wardrobe.detail.build") })).toBeVisible();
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
  await page.goto("/einstellungen#ki");
  await settled(page);
  await page.getByLabel(t("settings.ai.baseUrl")).fill("http://host.docker.internal:4010/v1");
  await page.getByRole("textbox", { name: t("settings.ai.apiKey") }).fill("words-instead-of-a-key");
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
  // The page loads its data again after the rating and once more after the comparison. Leaving in the middle of that makes
  // Next.js open this page again, right into the next test.
  await page.waitForFunction(() => performance.getEntriesByType("resource").filter((entry) => entry.name.includes("/outfits/kritik?_rsc=")).length >= 2);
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

test("garments of an outfit photo are saved although the phone has taken the photo back", async () => {
  const photo = `.data/e2e/taken-back-${test.info().project.name}.jpg`;
  copyFileSync(file("outfit"), photo);
  await page.goto("/schrank?neu=outfit");
  await settled(page);
  await page.getByTestId("outfit-photo").setInputFiles(photo);
  await page.getByRole("button", { name: t("products.scan.send") }).click();
  const skip = page.getByText(t("products.review.verdicts.skip"), { exact: true });
  await expect(skip).toHaveCount(3, { timeout: 30_000 });
  rmSync(photo);
  await page.getByRole("dialog").getByText(t("products.review.verdicts.new"), { exact: true }).first().click();
  for (const n of [1, 2]) await skip.nth(n).click();
  await page.getByRole("button", { name: t("products.review.save", { count: 1 }) }).click();
  await expect(page.getByText(t("products.review.saved"), { exact: true })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(t("wardrobe.photo.unreadable"))).toHaveCount(0);
});

test("recognised garments count as worn only after the person says which ones and when", async () => {
  // The provider of the tests knows no garment of this person, so the match is set here.
  sql(`UPDATE app.outfit_ratings r SET result = jsonb_set(jsonb_set(result, '{detections,0,itemId}', to_jsonb(i.ids[1]::text)), '{detections,1,itemId}', to_jsonb(i.ids[2]::text)) FROM (SELECT user_id, array_agg(id ORDER BY created_at) AS ids FROM app.items GROUP BY user_id) i WHERE i.user_id = r.user_id AND r.id = (SELECT id FROM app.outfit_ratings WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}') ORDER BY created_at DESC LIMIT 1)`);
  const worn = () => sql(`SELECT count(*) || '|' || coalesce(max(worn_on)::text, '') FROM app.item_wears WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`);
  await page.goto("/outfits/kritik");
  await settled(page);
  await page.locator("details", { hasText: "Flohmarkt" }).last().locator("summary").first().click();
  const ask = page.getByRole("region", { name: t("outfits.worn.title") }).filter({ visible: true });
  const day = ask.getByLabel(t("outfits.worn.day"));
  const today = await day.inputValue();
  expect(Math.abs(Date.parse(today) - Date.now())).toBeLessThan(2 * 86_400_000);
  expect(worn()).toBe("0|");
  await ask.locator("label").filter({ has: page.getByRole("checkbox") }).first().click();
  await day.fill("2026-01-02");
  await ask.scrollIntoViewIfNeeded();
  await page.screenshot({ path: `.data/e2e/worn-${test.info().project.name}.png` });
  await ask.getByRole("button", { name: t("outfits.worn.confirm", { count: 1 }) }).click();
  await expect(ask.getByRole("button", { name: t("outfits.worn.undo") })).toBeVisible();
  expect(worn()).toBe("1|2026-01-02");
  await page.goto("/schrank");
  await expect(page.locator("[data-item]").filter({ hasText: /1×.*2026/ })).toHaveCount(1);
});

test("a garment gets another picture, from the device or the shop, and keeps everything else", async () => {
  const media = () => mine("(SELECT m.id FROM app.media m WHERE m.item_id = items.id)", "items");
  const facts = () => mine("concat_ws('|', name, category, color_name, pattern, shop_url)", "items");
  sql(`UPDATE app.items SET shop_url = 'https://shop.example/p' WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`);
  const [before, first] = [facts(), media()];
  await page.goto("/schrank");
  await settled(page);
  await garment(0).click();
  const replace = page.getByRole("button", { name: t("wardrobe.picture.save") });
  await choose(page, t("wardrobe.picture.title"));
  await expect(replace).toBeDisabled();
  await page.getByTestId("new-picture").setInputFiles(file("jacke"));
  await replace.click();
  await expect(page.getByText(t("wardrobe.picture.saved"))).toBeVisible();
  const second = media();
  expect(second).not.toBe(first);
  // Inside the page, because in WebKit the service worker sends the requests.
  await page.evaluate((pictures) => {
    const online = window.fetch;
    window.fetch = async (input, init) => (String(input).endsWith("/api/shop") ? Response.json({ name: "x", brand: null, material: null, priceCents: null, color: null, sku: null, gtin: null, variants: [], pictures }) : online(input, init));
  }, ["jacke", "outfit", "schuhe-schwarz"].map((name) => readFileSync(file(name)).toString("base64")));
  await choose(page, t("wardrobe.picture.title"));
  await page.getByRole("button", { name: t("wardrobe.picture.fromShop") }).click();
  await expect(page.getByRole("radio", { name: /\d$/ })).toHaveCount(3);
  await expect(replace).toBeDisabled(); // nothing is chosen for the person
  await page.getByRole("radio", { name: t("products.shopPictureNo", { number: 2 }) }).check({ force: true });
  await page.getByRole("button", { name: t("products.nextPicture") }).click();
  await expect(page.getByRole("radio", { name: t("products.shopPictureNo", { number: 3 }) })).toBeChecked();
  await noOverflow(page, "another picture");
  await page.screenshot({ path: `.data/e2e/picture-${test.info().project.name}.png`, fullPage: true });
  await replace.click();
  await expect(page.getByText(t("wardrobe.picture.saved"))).toBeVisible();
  expect(media()).not.toBe(second);
  expect(facts()).toBe(before);
});

test("the AI sees the garments, and its looks can be compared and chosen", async () => {
  const user = `user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`;
  await addPhoto(page, "schuhe-schwarz", "shoes");
  await addPhoto(page, "pullover-offwhite", "top");
  // Setting up a provider never allows the pictures by itself. Only the person does.
  const allowed = () => sql(`SELECT rerank_enabled || '|' || looks_photos FROM app.ai_settings WHERE ${user}`);
  expect(allowed()).toBe("true|false");
  await page.goto("/einstellungen#ki");
  await settled(page);
  await page.locator("label").filter({ hasText: t("settings.ai.looksPhotos") }).click();
  await page.locator("#ki").getByRole("button", { name: t("common.save"), exact: true }).click();
  await expect.poll(allowed).toBe("true|true");
  sql(`UPDATE app.day_plans SET current_look = NULL, ai_looks = NULL WHERE ${user}`);
  await page.goto("/");
  await page.getByRole("button", { name: t("today.compare.open") }).click({ timeout: 30_000 });
  const asked = mock.requests.map((r) => JSON.stringify(r.body)).filter((body) => /task\W+looks/.test(body));
  expect(asked.at(-1)).toContain("data:image/");
  await expect(page.getByRole("button", { name: t("today.compare.back") })).toBeFocused();
  const cards = page.getByRole("region", { name: t("today.suggestions") }).getByRole("listitem").getByRole("button");
  await expect(cards.first()).toHaveAttribute("aria-pressed", "true");
  await noOverflow(page, "all looks");
  await cards.nth(1).click();
  await expect(page.getByRole("list", { name: t("today.look.label") })).toBeVisible();
  await expect(page.getByRole("group", { name: t("today.suggestions") }).getByRole("button").nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Idee 2\./)).toBeVisible();
});

test("the first look is there while the AI still writes, and stays when the others join", async () => {
  sql(`UPDATE app.day_plans SET current_look = NULL, ai_looks = NULL WHERE user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`);
  mock.setMode("trickle");
  await page.goto("/");
  const looks = page.getByRole("group", { name: t("today.suggestions") }).getByRole("button");
  const arriving = page.getByRole("button", { name: t("today.ai.arriving") });
  await expect(page.getByText(/Idee 1\./)).toBeVisible({ timeout: 30_000 });
  await expect(arriving).toBeDisabled();
  await expect(looks).toHaveCount(1);
  await noOverflow(page, "a look while others arrive");
  await page.screenshot({ path: `.data/e2e/arriving-${test.info().project.name}.png` });
  await expect(looks.nth(1)).toBeVisible({ timeout: 15_000 });
  await looks.nth(1).click();
  await expect(arriving).toHaveCount(0, { timeout: 15_000 });
  await expect(looks.nth(1)).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Idee 2\./)).toBeVisible();
  mock.setMode("ok");
  const titles = await looks.allInnerTexts();
  await page.reload();
  await expect(looks).toHaveText(titles);
});

test("an outfit begins with a piece from the closet, the AI completes it, and it becomes the look of the day", async () => {
  const user = `user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`;
  sql(`UPDATE app.day_plans SET current_look = NULL, ai_looks = NULL, pinned_item_id = NULL WHERE ${user}`);
  const [top, topName] = sql(`SELECT id, name FROM app.items WHERE category = 'top' AND ${user} ORDER BY created_at LIMIT 1`).split("|");
  await page.goto(`/schrank?teil=${top}`);
  await settled(page);
  // Escape closes the menu and leaves the piece open.
  await page.getByRole("button", { name: t("wardrobe.detail.more"), exact: true }).click();
  await expect(page.getByRole("menuitem")).not.toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menuitem")).toHaveCount(0);
  await page.getByRole("link", { name: t("wardrobe.detail.build") }).click();
  await expect(page).toHaveURL(new RegExp(`/outfits/neu\\?teil=${top}`));
  const today = page.getByRole("button", { name: t("outfits.builder.today") });
  await expect(today).toHaveCount(0);

  mock.setMode("500");
  await page.getByRole("button", { name: t("outfits.builder.completeAi") }).click();
  await expect(page.getByRole("button", { name: t("outfits.builder.without") })).toBeVisible({ timeout: 30_000 });
  mock.setMode("trickle");
  await page.getByRole("button", { name: t("outfits.builder.completeAi") }).click();
  const ideas = page.getByRole("group", { name: t("outfits.builder.ideas") }).getByRole("button");
  await expect(ideas.first()).toHaveAttribute("aria-pressed", "true", { timeout: 30_000 });
  await expect(page.getByRole("button", { name: t("outfits.builder.completing") })).toBeDisabled();
  await expect(today).toBeEnabled();
  await expect(page.getByRole("button", { name: t("outfits.builder.others") })).toBeEnabled({ timeout: 15_000 });
  mock.setMode("ok");
  if (topName) for (const name of await ideas.evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")))) expect(name).toContain(topName);
  await noOverflow(page, "builder with ideas");
  await ideas.last().click();
  await today.click();
  await expect(page.getByRole("list", { name: t("today.look.label") })).toBeVisible();
  expect(sql(`SELECT pinned_item_id = '${top}' AND current_look::text LIKE '%${top}%' FROM app.day_plans WHERE ${user} ORDER BY day DESC LIMIT 1`)).toBe("t");
});

test("a ChatGPT plan is connected with the copied address, makes the looks, and never hands over to the key by itself", async () => {
  test.setTimeout(120_000);
  const plan = await startMockChatGpt({ port: 4012, host: "0.0.0.0", publicHost: "host.docker.internal" });
  const user = `user_id = (SELECT id FROM auth.\\"user\\" WHERE email = '${email}')`;
  const access = () => sql(`SELECT access FROM app.ai_settings WHERE ${user}`);
  const ai = page.locator("#ki");
  const way = (name: "key" | "chatgpt") => ai.locator("label").filter({ hasText: new RegExp(`^${t(`settings.ai.access.${name}`)}$`) });
  try {
    await page.goto("/einstellungen#ki");
    await settled(page);
    expect(access()).toBe("key");
    await way("chatgpt").click();
    const address = ai.getByLabel(t("settings.ai.chatgpt.address"));
    const connect = ai.getByRole("button", { name: t("settings.ai.chatgpt.connect"), exact: true });
    // The page of OpenAI opens in a new tab and ends on an error page. Its address is all the app needs.
    const allow = async () => {
      const start = await ai.getByRole("link", { name: t("settings.ai.chatgpt.continue") }).getAttribute("href");
      return plan.allow((await page.request.get(start!, { maxRedirects: 0 })).headers().location);
    };
    const copied = await allow();
    await address.fill("https://chatgpt.com/");
    await connect.click();
    await expect(ai.getByText(t("settings.ai.chatgpt.errors.address"))).toBeVisible();
    expect(access()).toBe("key");
    await address.fill(copied);
    await noOverflow(page, "the copied address");
    await connect.click();
    await expect(ai.getByText(t("settings.ai.chatgpt.connected"))).toBeVisible({ timeout: 20_000 });
    expect(access()).toBe("chatgpt");

    await ai.getByRole("button", { name: t("settings.ai.models") }).click();
    const vision = ai.getByRole("combobox", { name: t("settings.ai.visionModel") });
    await vision.selectOption("plan-old");
    await expect(vision.getByRole("option", { name: "plan-hidden" })).toHaveCount(0);
    await ai.getByRole("button", { name: t("settings.ai.test") }).click();
    for (const part of ["testText", "testVision"] as const) await expect(ai.getByText(t("settings.ai.works", { part: t(`settings.ai.${part}`) }))).toBeVisible();
    // The plan searches the web too, unless the person does not want that.
    await page.goto("/schrank?neu=suche");
    const search = page.getByRole("dialog", { name: t("wardrobe.list.search") });
    await search.getByLabel(t("products.search.what")).fill("Hoodie");
    await search.getByRole("button", { name: t("products.search.start") }).click();
    await expect(search.getByRole("link", { name: t("products.search.view", { name: "Hoodie", host: "shop.example" }) })).toBeVisible({ timeout: 30_000 });
    expect(plan.calls.at(-1)!.body!.tools).toMatchObject([{ type: "web_search" }]);

    const forget = () => sql(`UPDATE app.day_plans SET current_look = NULL, ai_looks = NULL, pinned_item_id = NULL WHERE ${user}`);
    const withKey = mock.requests.length;
    forget();
    await page.goto("/");
    await expect(page.getByText(/Idee 1\./)).toBeVisible({ timeout: 30_000 });
    // This person lets the AI see the pieces, so the model for pictures answers.
    const looks = plan.calls.filter((c) => c.path === "/v1/responses").at(-1)!;
    expect(looks.body!.model).toBe("plan-old");
    expect(JSON.stringify(looks.body)).toContain("input_image");
    // The plan is used up: the app says so. The key would cost money, so it stays unused until the person chooses it.
    plan.state.answering = "limit";
    forget();
    await page.goto("/");
    await expect(page.getByText(t("aiErrors.plan_limit"))).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("link", { name: "chatgpt.com/settings/usage" })).toHaveAttribute("href", "https://chatgpt.com/settings/usage");
    expect(mock.requests.length).toBe(withKey);

    // OpenAI ended the sign-in. The next check notices it and offers the way back in.
    plan.state.answering = "ok";
    plan.endAccess({ forGood: true });
    await page.goto("/einstellungen#ki");
    await settled(page);
    await ai.getByRole("button", { name: t("settings.ai.test") }).click();
    await expect(ai.getByText(t("settings.ai.chatgpt.ended"))).toBeVisible();
    await address.fill(await allow());
    await connect.click();
    await expect(ai.getByText(t("settings.ai.chatgpt.connected"))).toBeVisible({ timeout: 20_000 });

    await way("key").click();
    await ai.getByRole("button", { name: t("settings.ai.access.useKey") }).click();
    await expect.poll(access).toBe("key");
    await way("chatgpt").click();
    await ai.getByRole("button", { name: t("settings.ai.chatgpt.disconnect") }).click();
    await expect(ai.getByText(t("settings.ai.chatgpt.disconnected"))).toBeVisible();
    expect(sql(`SELECT state || '|' || coalesce(ciphertext::text, '') FROM app.chatgpt_accounts WHERE ${user}`)).toBe("disconnected|");
    expect(access()).toBe("key");
  } finally {
    await plan.close();
  }
});

test("signing in at OpenRouter brings a key that nobody has to copy", async () => {
  const ai = page.locator("#ki");
  await page.goto("/einstellungen#ki");
  await settled(page);
  await ai.locator("label").filter({ hasText: new RegExp(`^${t("settings.ai.access.key")}$`) }).click();
  await ai.getByRole("combobox", { name: t("settings.ai.provider") }).selectOption({ label: "OpenRouter" });
  const start = await ai.getByRole("link", { name: t("settings.ai.openrouter.signIn") }).getAttribute("href");
  await noOverflow(page, "the sign-in at OpenRouter");
  // The page of OpenRouter leads the browser back to the app.
  const asked = (await page.request.get(start!, { maxRedirects: 0 })).headers().location;
  await page.goto(mock.allowOpenRouter(asked));
  await expect(ai.getByText(t("settings.ai.openrouter.results.connected"))).toBeVisible();
  await expect(ai.getByLabel(t("settings.ai.baseUrl"))).toHaveValue(/:4010\/api\/v1$/);
  await ai.getByRole("button", { name: t("settings.ai.models") }).click();
  await ai.getByRole("combobox", { name: t("settings.ai.visionModel") }).selectOption("mock-vision");
  await ai.getByRole("combobox", { name: t("settings.ai.textModel") }).selectOption("mock-text");
  await ai.getByRole("button", { name: t("settings.ai.test") }).click();
  for (const part of ["testText", "testVision"] as const) await expect(ai.getByText(t("settings.ai.works", { part: t(`settings.ai.${part}`) }))).toBeVisible();
  expect(mock.requests.at(-1)!.headers.authorization).toMatch(/^Bearer sk-or-mock-/);
});
