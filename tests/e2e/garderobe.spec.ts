import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import { startMockProvider, type MockProvider } from "../support/mock-provider";
import { startMockWeather } from "../support/mock-weather";
import { settled } from "../support/settled";
import { testStack } from "./global-setup";
import { choose, passStart } from "./support";

test.describe.configure({ mode: "serial" });

const A = { name: "Person A", email: "a@garderobe.test", password: "correct horse battery" };
const B = { name: "Person B", email: "b@garderobe.test", password: "staple battery horse" };
const file = (name: string) => `.data/e2e/${name}.jpg`;
let a: Page, b: Page, mock: MockProvider, weather: Awaited<ReturnType<typeof startMockWeather>>;
let photoOfA = "";
const phone = async (browser: Browser) => (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, locale: "de-DE", timezoneId: "Europe/Berlin" })).newPage();
/** Rows of a query as the setup account, for what the interface must not be able to show. */
const sql = (query: string) => testStack().compose("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "${query}"`).trim();

test.beforeAll(async ({ browser }) => {
  mock = await startMockProvider({ port: 4010, host: "0.0.0.0" });
  weather = await startMockWeather(4011);
  [a, b] = [await phone(browser), await phone(browser)];
});
test.afterAll(async () => { await Promise.all([mock?.close(), weather?.close()]); });

async function signIn(page: Page, who: typeof A) {
  await page.goto("/anmelden");
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel("Passwort", { exact: true }).fill(who.password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => u.pathname === "/");
}
async function account(page: Page, who: typeof A) {
  await page.getByLabel("Wie sollen wir dich nennen?").fill(who.name);
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel(/^Passwort/).fill(who.password);
  await page.getByRole("button", { name: "Konto anlegen" }).click();
}

test("the setup code opens the first account exactly once", async ({ browser }) => {
  await a.goto("/");
  await expect(a).toHaveURL(/einrichten/);
  await a.getByLabel("Einrichtungscode").fill("guess");
  await account(a, A);
  await expect(a.getByText("Dieser Einrichtungscode stimmt nicht")).toBeVisible();
  await a.getByLabel("Einrichtungscode").fill(testStack().env().SERVICE_PASSWORD_64_SETUP);
  await account(a, A);
  // The own AI provider and the look come first, both can wait.
  await passStart(a);
  // Then the questions about style. They wait on request and do not come back by themselves.
  await expect(a.getByRole("heading", { name: "Über dich" })).toBeVisible();
  await a.getByLabel("Schuhe", { exact: true }).fill("43");
  await a.getByRole("button", { name: "Weiter" }).click();
  await expect(a.getByRole("heading", { name: "Dein Stil" })).toBeFocused();
  await a.getByRole("button", { name: "Später" }).click();
  await expect(a.getByRole("heading", { name: "Fotografiere ein Teil, das du gern trägst" })).toBeVisible();
  await a.reload();
  await expect(a.getByRole("heading", { name: "Fotografiere ein Teil, das du gern trägst" })).toBeVisible();
  const other = await phone(browser);
  await other.goto("/einrichten");
  await expect(other).toHaveURL(/anmelden/);
  const direct = await other.request.post("/api/auth/sign-up/email", { data: { name: "x", email: "x@garderobe.test", password: A.password }, headers: { origin: testStack().url } });
  expect(direct.ok()).toBe(false);
  await other.context().close();
});

test("three photos without AI become the first look", async () => {
  const add = async (name: string, category: string) => {
    await a.getByTestId("photos").setInputFiles(file(name));
    await a.locator("label").filter({ hasText: new RegExp(`^${category}$`) }).first().click();
  };
  await add("pullover-offwhite", "Oberteil");
  await expect(a.getByText("Für einen vollständigen Look fehlt: Hose und Schuhe.")).toBeVisible();
  await a.getByRole("link", { name: "Teil hinzufügen" }).click();
  await add("hose-dunkelblau", "Hose");
  await a.getByRole("button", { name: "Fertig" }).click();
  await a.getByRole("button", { name: "Hinzufügen" }).click();
  await add("schuhe-schwarz", "Schuhe");
  await a.getByRole("button", { name: "Fertig" }).click();
  await a.getByRole("link", { name: "Heute" }).click();
  await expect(a.getByRole("list", { name: "Dein Look" }).getByRole("listitem")).toHaveCount(3);
  // One possible look means one look, without empty places for others.
  await expect(a.getByRole("group", { name: "Vorschläge" })).toHaveCount(0);
});

test("a batch with failures repeats only the failed photos", async () => {
  await a.goto("/schrank?neu=1");
  await a.getByTestId("photos").setInputFiles([file("schuhe-3"), file("kaputt"), file("schuhe-4")]);
  await a.getByLabel("Alle offenen Fotos einordnen").selectOption("shoes");
  await expect(a.getByText("Schuhe gespeichert")).toHaveCount(2);
  await expect(a.getByText("Dieses Bild kann dein Browser nicht lesen")).toBeVisible();
  await expect(a.getByRole("button", { name: "Nochmal", exact: true })).toHaveCount(1);
  await a.getByRole("button", { name: "Nochmal", exact: true }).click();
  await expect(a.getByText("Dieses Bild kann dein Browser nicht lesen")).toBeVisible();
  expect(sql("SELECT count(*) FROM app.items")).toBe("5");
});

test("weather comes from the chosen place and survives an outage with its age", async () => {
  await a.goto("/einstellungen#alltag");
  const place = a.getByRole("combobox", { name: "Ort suchen" });
  const found = a.getByRole("listbox", { name: "Gefundene Orte" }).getByRole("option");
  await settled(a);
  // While typing, with the keyboard alone, and never with the same number in the United States.
  await place.pressSequentially("10115");
  await expect(found).toHaveText([/^10115 Berlin/, /^10115 Tallinn/]);
  await place.fill("Berl");
  await expect(found).toHaveText([/^BerlinDeutschland/, /New Hampshire/]);
  await place.press("Enter");
  await expect(place).toBeHidden();
  await a.getByRole("button", { name: "Speichern", exact: true }).first().click();
  await expect(a.getByText("Gespeichert.", { exact: true })).toBeVisible();
  await a.goto("/");
  await expect(a.getByText("6° und Regen · mittags 19°")).toBeVisible();
  // Cold rain and no jacket: a look is complete without one.
  await expect(a.getByRole("list", { name: "Dein Look" }).getByRole("listitem")).toHaveCount(3);
  await a.goto("/schrank?neu=1");
  await a.getByTestId("photos").setInputFiles(file("jacke"));
  await a.locator("label").filter({ hasText: /^Jacke/ }).first().click();
  await expect.poll(() => sql("SELECT count(*) FROM app.items WHERE category = 'outerwear'")).toBe("1");
  await a.goto("/");
  await expect(a.getByRole("list", { name: "Dein Look" }).getByRole("listitem")).toHaveCount(4);
  weather.state.down = true;
  await a.reload();
  await expect(a.getByText("6° und Regen · mittags 19°")).toBeVisible();
  await a.getByRole("button", { name: "Warum?" }).click();
  await expect(a.getByText(/Open-Meteo für Berlin, Stand/)).toBeVisible();
  await a.getByRole("button", { name: "Schließen" }).click();
  weather.state.down = false;
});

const boxes = (page: Page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>("[data-piece]:not([data-piece='shoes-0'])"), ...[...document.querySelectorAll<HTMLElement>("button")].filter((e) => /Heute getragen/.test(e.textContent!))].map((e) => { const r = e.getBoundingClientRect(); return [e.dataset.piece ?? "main", [r.x, r.y, r.width, r.height]]; })));

test("shoes change in three inputs, nothing else moves, and wearing counts once", async () => {
  await a.goto("/");
  await expect(a.locator("[data-ready]")).toBeVisible();
  const before = await boxes(a);
  const shoes = a.locator("[data-piece='shoes-0'] button");
  const photo = shoes.locator("img");
  const old = await photo.getAttribute("src");
  await shoes.click();
  await a.getByRole("button", { name: "Heute nicht" }).click();
  await expect(photo).not.toHaveAttribute("src", old!);
  await expect(shoes).toBeFocused();
  await a.waitForLoadState("networkidle");
  const after = await boxes(a);
  for (const [name, box] of Object.entries(before)) for (const [i, v] of box.entries()) expect(Math.abs(v - after[name][i]), name).toBeLessThanOrEqual(1);
  await a.getByRole("button", { name: "Heute getragen" }).click();
  await expect(a.getByText("Für heute eingetragen")).toBeVisible();
  expect(sql("SELECT count(*) FROM app.wear_log")).toBe("1");
  expect(sql("SELECT count(*) FROM app.daily_exclusions")).toBe("1");
  expect(sql("SELECT count(*) FROM app.learned_preferences")).toBe("0");
  await a.reload();
  await expect(a.getByText("Für heute eingetragen")).toBeVisible();
  await a.getByRole("button", { name: "Korrigieren" }).click();
  await expect(a.getByRole("button", { name: "Heute getragen" })).toBeVisible();
  expect(sql("SELECT count(*) FROM app.wear_log")).toBe("0");
  // The rejection of the day still holds. Undo is only offered for the latest swap.
  await expect(photo).not.toHaveAttribute("src", old!);
});

test("undo brings back garment and daily preference; ten quick changes end with the last one", async () => {
  const shoes = a.locator("[data-piece='shoes-0'] button");
  const photo = shoes.locator("img");
  const old = await photo.getAttribute("src");
  await shoes.click();
  await a.getByRole("button", { name: "Heute nicht" }).click();
  await a.getByRole("button", { name: "Rückgängig" }).click();
  await expect(photo).toHaveAttribute("src", old!);
  await a.waitForLoadState("networkidle");
  expect(sql("SELECT count(*) FROM app.daily_exclusions")).toBe("1");
  // A reload drops a change that is still on its way. That is not what this test is about, so it waits for the last answer.
  let open = 0;
  const [sent, answered] = [() => { open++; }, () => { open--; }];
  a.on("request", sent).on("requestfinished", answered).on("requestfailed", answered);
  for (let i = 0; i < 10; i++) {
    await shoes.click();
    const option = a.getByRole("dialog").getByRole("listitem").getByRole("button").first();
    await option.waitFor();
    await option.click();
  }
  const shown = await photo.getAttribute("src");
  await settled(a);
  await expect.poll(() => open).toBeLessThanOrEqual(0);
  a.off("request", sent).off("requestfinished", answered).off("requestfailed", answered);
  expect(await photo.getAttribute("src")).toBe(shown);
  await a.reload();
  expect(await photo.getAttribute("src")).toBe(shown);
});

test("shoes lent on another device never slip through", async ({ browser }) => {
  const second = await phone(browser);
  await signIn(second, A);
  await a.goto("/");
  const shoes = a.locator("[data-piece='shoes-0'] img");
  const media = (await shoes.getAttribute("src"))!.match(/media\/([^?]+)/)![1];
  const item = sql(`SELECT item_id FROM app.media WHERE id = '${media}'`);
  await second.goto(`/schrank?teil=${item}`);
  await second.getByText("Verliehen", { exact: true }).click();
  await second.waitForLoadState("networkidle");
  await a.getByRole("button", { name: "Heute getragen" }).click();
  await expect(a.getByText(/verliehen\. Es wurde nichts eingetragen\./)).toBeVisible();
  expect(sql("SELECT count(*) FROM app.wear_log")).toBe("0");
  await a.getByRole("button", { name: "Ersatz ansehen" }).click();
  await expect(a.getByText(/verliehen\. Jetzt:/)).toBeVisible();
  await second.getByText("Verfügbar", { exact: true }).click();
  await second.waitForLoadState("networkidle");
  await second.context().close();
});

test("a lost connection keeps the draft and saves on request", async () => {
  await a.goto("/");
  await a.context().setOffline(true);
  await a.getByRole("button", { name: "Heute getragen" }).click();
  await expect(a.getByText(/Dein Look bleibt hier stehen/)).toBeVisible();
  await expect(a.getByText("Für heute eingetragen")).toHaveCount(0);
  await a.context().setOffline(false);
  await a.getByRole("button", { name: "Nochmal speichern" }).click();
  await expect(a.getByText("Für heute eingetragen")).toBeVisible();
  expect(sql("SELECT count(*) FROM app.wear_log")).toBe("1");
});

test("search, filter, position and focus survive opening a garment", async () => {
  await a.goto("/schrank");
  await a.getByRole("group", { name: "Kategorie" }).getByRole("button", { name: "Schuhe" }).click();
  await expect(a.locator("[data-item]")).toHaveCount(3);
  const tile = a.locator("[data-item]").last();
  const id = await tile.getAttribute("data-item");
  await tile.click();
  await expect(a.getByRole("button", { name: "Zurück zum Closet" })).toBeFocused();
  await a.goBack();
  await expect(a.locator(`[data-item='${id}']`)).toBeFocused();
  await expect(a.locator("[data-item]")).toHaveCount(3);
});

test("the style profile resumes, finishes once and stays editable", async () => {
  await a.goto("/");
  await a.getByRole("link", { name: "Stilprofil fortsetzen" }).click();
  await expect(a.getByRole("heading", { name: "Dein Stil" })).toBeVisible();
  await a.getByRole("button", { name: "Punk", exact: true }).click();
  await a.getByRole("radio", { name: "Nicht meins" }).check({ force: true });
  await a.getByRole("button", { name: "Business", exact: true }).click();
  await a.getByRole("button", { name: "Weiter" }).click();
  await expect(a.getByRole("heading", { name: "Deine Farben" })).toBeVisible();
  // Answers are kept on the way back, also with the button of the browser.
  await a.goBack();
  await expect(a.getByRole("button", { name: "Punk, Hauptstil" })).toBeVisible();
  for (let step = 2; step < 10; step++) {
    await a.locator("footer button").last().click();
    await expect(a.getByText(`Schritt ${step + 1} von 10`)).toBeVisible();
  }
  await a.getByRole("button", { name: "Fertig" }).click();
  await expect(a.getByText("Deine Basis ist Punk. Nicht deins: Business.")).toBeVisible();
  await a.goto("/");
  await expect(a.locator("[data-ready]")).toBeVisible();
  await expect(a.getByText("Stilprofil fortsetzen")).toHaveCount(0);

  await a.goto("/stil");
  await a.getByRole("link", { name: /^Hauptstil/ }).click();
  await a.getByRole("button", { name: "Grunge", exact: true }).click();
  await a.getByRole("button", { name: "Fertig" }).click();
  await expect(a.getByText("Deine Basis ist Punk und Grunge.", { exact: false })).toBeVisible();
  // A second tap takes one of the main styles back.
  await a.getByRole("link", { name: /^Hauptstile/ }).click();
  await a.getByRole("button", { name: "Punk, Hauptstil" }).click();
  await a.getByRole("button", { name: "Fertig" }).click();
  await expect(a.getByText("Deine Basis ist Grunge.", { exact: false })).toBeVisible();
  await a.getByRole("link", { name: /^Über dich/ }).click();
  await expect(a.getByLabel("Schuhe", { exact: true })).toHaveValue("43");
});

test("memory keeps, pauses and forgets what the person says", async () => {
  await a.goto("/einstellungen/memory");
  await a.getByRole("button", { name: "Etwas merken" }).click();
  await a.getByLabel("Was soll Noise AI wissen?").fill("Keine Shorts im Büro");
  await a.getByRole("button", { name: "Speichern" }).click();
  await expect(a.getByRole("dialog")).toHaveCount(0);
  await expect(a.getByText("Keine Shorts im Büro")).toBeVisible();
  await a.getByRole("button", { name: "Ausschalten" }).click();
  await expect(a.getByText("Von dir festgehalten, ausgeschaltet")).toBeVisible();
  await a.reload();
  await a.getByRole("button", { name: "Alles vergessen" }).click();
  await a.getByRole("button", { name: "Vergessen", exact: true }).click();
  await expect(a.getByText("Keine Shorts im Büro")).toHaveCount(0);
  expect(sql("SELECT count(*) FROM app.memories")).toBe("0");
});

test("an invited account sees nothing of the first, and copied photo links are worthless", async ({ browser }) => {
  await a.goto("/einstellungen#konto");
  await a.getByLabel("Für wen?").fill("B");
  await a.getByRole("button", { name: "Link erstellen" }).click();
  const link = await a.getByLabel(/Nur jetzt sichtbar/).inputValue();
  await b.goto(link);
  await account(b, B);
  await passStart(b);
  await b.getByRole("button", { name: "Später" }).click();
  await expect(b.getByRole("heading", { name: "Fotografiere ein Teil, das du gern trägst" })).toBeVisible();
  photoOfA = `/api/media/${sql("SELECT id FROM app.media LIMIT 1")}`;
  expect((await a.request.get(`${photoOfA}?variant=full`)).status()).toBe(200);
  const unknown = await b.request.get("/api/media/00000000-0000-4000-8000-000000000000");
  const anonymous = await phone(browser);
  for (const variant of ["full", "card", "thumb"]) {
    for (const client of [b, anonymous]) {
      const answer = await client.request.get(`${photoOfA}?variant=${variant}`);
      expect(answer.status()).toBe(404);
      expect((await answer.body()).length).toBe(0);
      expect(Object.keys(answer.headers()).sort()).toEqual(Object.keys(unknown.headers()).sort());
    }
  }
  await anonymous.goto(link);
  await account(anonymous, { ...B, email: "c@garderobe.test" });
  await expect(anonymous.getByText(/abgelaufen oder wurde schon benutzt/)).toBeVisible();
  await anonymous.context().close();
  const forged = await b.request.post("/api/items", { headers: { origin: "https://evil.example" }, multipart: { uploadKey: crypto.randomUUID(), category: "top" } });
  expect(forged.status()).toBe(403);
  const [mine, theirs] = await Promise.all([a, b].map(async (page) => (await page.request.get("/api/export")).json()));
  expect(mine.profil[0].style.styles.Grunge).toBe("main");
  expect(mine.teile.length).toBeGreaterThan(0);
  expect([theirs.profil.length, theirs.teile.length, theirs.fotos.length]).toEqual([1, 0, 0]);
  const stranger = await phone(browser);
  expect((await stranger.request.get("/api/export")).status()).toBe(401);
  await stranger.context().close();
});

test("own AI provider: key stays hidden, analysis respects manual edits, a new address drops the key", async () => {
  await a.goto("/einstellungen#ki");
  await a.getByLabel("Base-URL").fill("http://host.docker.internal:4010/v1");
  await a.getByRole("textbox", { name: "API-Key" }).fill("sk-test-0123456789-ABCD");
  await a.getByLabel("Modell für Bilder").fill("mock-vision");
  await a.getByLabel(/^Modell für Text/).fill("mock-text");
  await a.getByRole("button", { name: "Verbindung testen" }).click();
  await expect(a.getByText("Text: funktioniert.")).toBeVisible();
  await expect(a.getByText("Bild: funktioniert.")).toBeVisible();
  await a.reload();
  await expect(a.getByText(/Gesetzt, endet auf ABCD/)).toBeVisible();
  expect(await a.content()).not.toContain("sk-test-0123456789");
  expect(mock.requests.every((r) => !r.headers.cookie)).toBe(true);

  await a.goto("/schrank");
  await a.locator("[data-item]").last().click();
  await choose(a, "Foto analysieren");
  await expect(a.getByText("Rundhals · gerippter Saum")).toBeVisible({ timeout: 30_000 });

  mock.setMode("invalid_json");
  await choose(a, "Erneut analysieren");
  await expect(a.getByText("Dein Foto ist gespeichert.", { exact: false })).toBeVisible({ timeout: 60_000 });

  mock.setMode("ok");
  await a.goto("/einstellungen#ki");
  await a.getByLabel("Base-URL").fill("http://host.docker.internal:4010/other");
  await expect(a.getByText("Der bisherige Key gehört zur alten Adresse", { exact: false })).toBeVisible();
  await a.getByRole("button", { name: "Modelle laden" }).click();
  await expect(a.getByText(/Modelle geladen/)).toBeVisible();
  expect(mock.requests.filter((r) => r.path.startsWith("/other")).length).toBeGreaterThan(0);
  expect(mock.requests.filter((r) => r.path.startsWith("/other")).every((r) => !r.headers.authorization)).toBe(true);
  expect(sql("SELECT count(*) FROM app.ai_credentials")).toBe("0");
});

test("a rating without storage leaves no photo behind", async () => {
  const count = () => testStack().compose("exec", "-T", "garderobe", "sh", "-c", "find /data/media -type f | wc -l").trim();
  const [files, rows] = [count(), sql("SELECT count(*) FROM app.media")];
  await a.goto("/outfits/kritik");
  await a.locator("input[type=file]").setInputFiles(file("pullover-offwhite"));
  await expect(a.getByText("host.docker.internal:4010")).toBeVisible();
  await a.getByText("Ausstellung", { exact: true }).click();
  await a.getByRole("button", { name: "Senden und beurteilen" }).click();
  await expect(a.getByText("Tausche den Mantel gegen die kurze Jacke.")).toBeVisible({ timeout: 30_000 });
  await expect(a.getByText("nicht beurteilbar")).toBeVisible();
  expect(count()).toBe(files);
  expect(sql("SELECT count(*) FROM app.media")).toBe(rows);
  expect(sql("SELECT count(*) FROM app.outfit_ratings WHERE photo_stored")).toBe("0");
  mock.setMode("429");
  await a.locator("input[type=file]").setInputFiles(file("pullover-offwhite"));
  await a.getByText("Ausstellung", { exact: true }).click();
  await a.getByRole("button", { name: "Senden und beurteilen" }).click();
  await expect(a.getByText(/Limit oder Guthaben ausgeschöpft/)).toBeVisible({ timeout: 30_000 });
  mock.setMode("ok");
});

test("an outfit photo becomes single garments, and nothing is stored before the person decides", async () => {
  const count = () => Number(sql("SELECT count(*) FROM app.items"));
  const before = count();
  await a.goto("/schrank?neu=1");
  await a.getByRole("link", { name: /Alle Teile aus einem Outfit-Foto/ }).click();
  await a.getByTestId("outfit-photo").setInputFiles(file("outfit"));
  await expect(a.getByText("host.docker.internal:4010")).toBeVisible();
  await a.getByRole("button", { name: "Senden und Teile finden" }).click();
  await expect(a.getByRole("heading", { name: "3 Teile gefunden" })).toBeVisible({ timeout: 30_000 });
  expect(count()).toBe(before);

  // Lookalikes get one second look. It only adds a hint; the choice stays open.
  await expect(a.getByRole("group", { name: "Hose, dunkelblau", exact: true }).getByText(/^Der Bildvergleich meint: Es ist „/)).toBeVisible({ timeout: 30_000 });
  expect(mock.requests.filter((r) => /task\W+compare/.test(JSON.stringify(r.body))).length).toBe(1);

  await settled(a);
  await a.screenshot({ path: ".data/e2e/outfit-found.png" });

  // Closing the sheet and visiting another page keeps the result, decisions included, without a second request.
  const requests = mock.requests.length;
  await a.getByRole("group", { name: "Strickpullover, offwhite", exact: true }).getByLabel(/^Marke/).fill("Strickwerk");
  await a.getByRole("button", { name: "Schließen" }).click();
  await a.getByRole("link", { name: "Outfits", exact: true }).click();
  await expect(a).toHaveURL(/outfits/);
  await a.getByRole("link", { name: "Closet", exact: true }).click();
  await a.getByRole("button", { name: "Outfit-Foto: noch 3 Teile offen" }).click();
  await expect(a.getByRole("group", { name: "Strickpullover, offwhite", exact: true }).getByLabel(/^Marke/)).toHaveValue("Strickwerk");
  expect(mock.requests.length).toBe(requests);

  // Trousers and shoes in the wardrobe could be these, so the app asks instead of adding them twice.
  const card = (name: string) => a.getByRole("group", { name, exact: true });
  const save = a.getByRole("button", { name: /Teile? speichern$/ });
  await expect(a.getByText("Entscheide noch bei 2 Teilen.")).toBeVisible();
  await expect(save).toBeDisabled();
  await card("Strickpullover, offwhite").getByText("Habe ich schon", { exact: true }).click();
  const trousers = a.getByRole("group", { name: "Hose, dunkelblau", exact: true });
  await trousers.getByText("Neu", { exact: true }).click();
  await trousers.getByLabel(/^Art/).fill("Chino");
  const chino = card("Chino, dunkelblau");
  await card("Sneaker, rot").getByText("Neu", { exact: true }).click();
  await chino.getByLabel(/^Marke/).fill("Hosenhaus");

  // The server itself refuses the inside of the network; the answer of a public shop is played back.
  expect(await a.evaluate(async () => (await fetch("/api/shop", { method: "POST", body: JSON.stringify({ url: "https://host.docker.internal/x" }) })).status)).toBe(502);
  const picture = (await sharp({ create: { width: 300, height: 400, channels: 3, background: "#1f2c4c" } }).webp().toBuffer()).toString("base64");
  await a.route("**/api/shop", (route) => route.fulfill({ json: { name: "Chino Modell 7", brand: "Anders", material: "Baumwolle", priceCents: 5990, color: "Navy", sku: "C-7", gtin: null, variants: [], pictures: [picture] } }));
  await chino.getByLabel("Link zum Shop").fill("shop.example/chino-7");
  await chino.getByRole("button", { name: "Bild und Daten vom Shop holen" }).click();
  await expect(chino.getByRole("radio", { name: "Shopbild" })).toBeChecked();
  await expect(chino.getByLabel(/^Marke/)).toHaveValue("Hosenhaus");
  // A brand that was read from the garment is shown, not asked for.
  await card("Sneaker, rot").getByText("Angaben und Bild ändern").click();
  await expect(card("Sneaker, rot").getByLabel(/^Marke/)).toHaveValue("Laufgut");

  const { violations } = await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await a.screenshot({ path: ".data/e2e/outfit-scan.png" });
  await a.setViewportSize({ width: 320, height: 740 });
  expect(await a.getByRole("dialog").evaluate((d) => [...d.querySelectorAll("*")].some((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === "auto"))).toBe(false);
  await a.screenshot({ path: ".data/e2e/outfit-scan-320.png" });
  await a.setViewportSize({ width: 390, height: 844 });

  // One request fails; only that garment is sent again.
  let refused = false;
  await a.route("**/api/items", (route) => (refused ? route.continue() : ((refused = true), route.abort())));
  await save.click();
  await expect(a.getByText("Keine Verbindung. Dieses Teil wurde nicht gespeichert.")).toBeVisible();
  await expect(save).toHaveText("1 Teil speichern");
  await save.click();
  await expect(a.getByText("2 Teile liegen jetzt im Closet.")).toBeVisible();
  await a.unroute("**/api/items");
  await a.unroute("**/api/shop");
  expect(count()).toBe(before + 2);
  expect(sql("SELECT name, brand, shop_url, price_cents, material, analysis_status FROM app.items WHERE brand = 'Hosenhaus'")).toBe("Chino Modell 7|Hosenhaus|https://shop.example/chino-7||cotton|done");
  await a.getByRole("button", { name: "Fertig" }).click();
  await expect(a.getByRole("button", { name: /^Outfit-Foto/ })).toHaveCount(0);
  await a.getByRole("button", { name: "Chino Modell 7" }).click();
  await expect(a.getByRole("link", { name: /Im Shop ansehen/ })).toHaveAttribute("href", "https://shop.example/chino-7");
  // Later tests rely on the wardrobe as it was.
  for (const name of ["Chino Modell 7", "Sneaker, rot"]) {
    await a.goto("/schrank");
    await a.getByRole("button", { name }).click();
    await choose(a, "Löschen");
    await a.getByRole("button", { name: "Endgültig löschen" }).click();
    await expect(a.getByRole("button", { name })).toHaveCount(0);
  }
});

test("a shop link becomes a garment, warns about a second one and adds to an own garment", async () => {
  const count = () => Number(sql("SELECT count(*) FROM app.items"));
  const before = count();
  const image = async (background: string) => (await sharp({ create: { width: 640, height: 800, channels: 3, background } }).webp().toBuffer()).toString("base64");
  const [front, back, red] = [await image("#1c1c1e"), await image("#3b3d42"), await image("#b5302c")];
  const variants = [{ color: "Schwarz", url: "https://shop.example/hoodie" }, { color: "Rot", url: "https://shop.example/hoodie?farbe=rot" }];
  const asked: { url: string; color: string | null }[] = [];
  let closed = true;
  await a.route("**/api/shop", (route) => {
    const question = route.request().postDataJSON();
    asked.push(question);
    if (closed) return route.fulfill({ status: 502, json: { error: "Dieser Shop lässt OUTFITNOISE nicht auf die Seite." } });
    const isRed = question.color === "Rot";
    return route.fulfill({ json: { name: "Hoodie Cursed", brand: "Bandshop", material: "Baumwolle", priceCents: 5990, color: isRed ? "Rot" : "Schwarz", sku: isRed ? "H-R" : "H-S", gtin: null, variants, pictures: isRed ? [red] : [front, back] } });
  });
  const axe = async () => {
    await settled(a);
    expect((await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  };

  await a.goto("/schrank?neu=1");
  await a.getByRole("link", { name: /Teil aus einem Shop-Link/ }).click();
  const sheet = a.getByRole("dialog", { name: "Teil aus einem Shop-Link" });
  await sheet.getByLabel("Link zur Produktseite").fill("shop.example/hoodie");
  await sheet.getByRole("button", { name: "Produkt lesen" }).click();
  // A shop that refuses does not end the entry: own picture and typing still work.
  await expect(sheet.getByRole("alert")).toContainText("nicht auf die Seite");
  await sheet.getByLabel("Deine Größe").fill("L");
  await expect(sheet.getByRole("button", { name: "Teil speichern" })).toBeDisabled();
  closed = false;
  await sheet.getByRole("button", { name: "Noch einmal lesen" }).click();
  await expect(sheet.getByLabel(/^Name/)).toHaveValue("Hoodie Cursed");
  await expect(sheet.getByLabel("Deine Größe")).toHaveValue("L");
  await expect(sheet.getByRole("radio", { name: "Shopbild 1" })).toBeChecked();
  await sheet.getByText("Oberteil", { exact: true }).click();
  await axe();
  await sheet.getByRole("radio", { name: "Shopbild 1" }).scrollIntoViewIfNeeded();
  await a.screenshot({ path: ".data/e2e/shop-link.png" });
  await a.setViewportSize({ width: 1440, height: 900 });
  await a.screenshot({ path: ".data/e2e/shop-link-1440.png" });
  await a.setViewportSize({ width: 390, height: 844 });
  await sheet.getByText("Rot", { exact: true }).click();
  await expect(sheet.getByText(/Artikel H-R/)).toBeVisible();
  expect(asked.at(-1)).toEqual({ url: "https://shop.example/hoodie?farbe=rot", color: "Rot" });
  await expect(sheet.getByRole("radio", { name: /^Shopbild/ })).toHaveCount(1);
  expect(count()).toBe(before);
  await sheet.getByRole("button", { name: "Teil speichern" }).click();
  await expect(sheet).toBeHidden();
  expect(sql("SELECT size, color_name, coalesce(price_cents::text, '-'), product->>'sku', shop_url FROM app.items WHERE name = 'Hoodie Cursed'")).toBe("L|red|-|H-R|https://shop.example/hoodie?farbe=rot");

  // The same link again: a warning, and the way to the garment that is already there.
  await a.goto("/schrank?neu=link");
  await sheet.getByLabel("Link zur Produktseite").fill("https://www.shop.example/hoodie?farbe=rot&utm_source=mail");
  await expect(sheet.getByText(/liegt schon in deinem Closet: „Hoodie Cursed“/)).toBeVisible();
  await a.setViewportSize({ width: 320, height: 740 });
  await a.screenshot({ path: ".data/e2e/shop-link-320.png" });
  await a.setViewportSize({ width: 390, height: 844 });
  await sheet.getByRole("button", { name: "Vorhandenes ansehen" }).click();
  await expect(a.getByRole("heading", { name: "Hoodie Cursed" })).toBeVisible();
  await expect(a.getByText("H-R")).toBeVisible();

  // Facts for an own garment. The picture changes only when one is chosen.
  await choose(a, "Daten vom Shop holen");
  await a.getByLabel("Link zur Produktseite").fill("shop.example/hoodie");
  await a.getByRole("button", { name: "Produkt lesen" }).click();
  await expect(a.getByRole("radio", { name: "Shopbild 2" })).not.toBeChecked();
  await a.getByRole("radio", { name: "Shopbild 2" }).click();
  await axe();
  await a.screenshot({ path: ".data/e2e/shop-connect.png" });
  await a.setViewportSize({ width: 1440, height: 900 });
  await a.screenshot({ path: ".data/e2e/shop-connect-1440.png" });
  await a.setViewportSize({ width: 390, height: 844 });
  const picture = sql("SELECT m.id FROM app.media m JOIN app.items i ON i.id = m.item_id WHERE i.name = 'Hoodie Cursed'");
  await a.getByRole("button", { name: "Übernehmen" }).click();
  await expect(a.getByText("Übernommen.")).toBeVisible();
  expect(sql("SELECT m.id FROM app.media m JOIN app.items i ON i.id = m.item_id WHERE i.name = 'Hoodie Cursed'")).not.toBe(picture);
  expect(sql("SELECT product->>'sku' FROM app.items WHERE name = 'Hoodie Cursed'")).toBe("H-S");
  await a.unroute("**/api/shop");
  await choose(a, "Löschen");
  await a.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(a.getByRole("button", { name: "Hoodie Cursed" })).toHaveCount(0);
  expect(count()).toBe(before);
});

test("an online search offers results, compares them, and only the person chooses", async () => {
  // The search exists for two providers only, so the address is swapped below the app; no request leaves the browser.
  const address = sql("SELECT base_url FROM app.ai_settings");
  await a.goto("/schrank?neu=1");
  await expect(a.getByRole("link", { name: /Teil aus einem Shop-Link/ })).toBeVisible();
  await expect(a.getByRole("link", { name: /Produkt online suchen/ })).toHaveCount(0);
  sql("UPDATE app.ai_settings SET base_url = 'https://api.openai.com/v1'");

  const image = async (background: string) => (await sharp({ create: { width: 320, height: 400, channels: 3, background } }).webp().toBuffer()).toString("base64");
  const hit = (n: number, name: string, more: object = {}) => ({ url: `https://shop${n}.example/p`, host: `shop${n}.example`, name, brand: "Bandshop", color: "Schwarz", priceCents: 5990, match: null, reason: null, picture: null, ...more });
  const candidates = [
    hit(1, "Hoodie Classic", { picture: await image("#3b3d42") }), hit(2, "Hoodie Cursed Backprint Oversized Heavyweight", { picture: await image("#1c1c1e") }),
    hit(3, "Zip-Hoodie", { priceCents: null }), hit(4, "T-Shirt Cursed", { picture: await image("#b5302c") }),
  ];
  const asked: { query: string; itemId: string | null }[] = [];
  let compared = 0;
  let sent = "";
  let fail = true;
  await a.route("**/api/products/search", (route) => {
    asked.push(route.request().postDataJSON());
    return fail ? route.fulfill({ status: 429, json: { error: "Der Anbieter bremst gerade." } }) : route.fulfill({ json: { id: "11111111-1111-4111-8111-111111111111", candidates } });
  });
  await a.route("**/api/products/compare", (route) => {
    compared++;
    sent = route.request().postDataBuffer()!.toString("latin1");
    return route.fulfill({ json: { candidates: [
      { url: candidates[0].url, match: "similar", reason: "Ohne Rückenprint." }, { url: candidates[1].url, match: "same", reason: "Schnitt und Rückenprint stimmen überein." },
      { url: candidates[2].url, match: null, reason: null }, { url: candidates[3].url, match: "different", reason: "Kein Hoodie." },
    ] } });
  });
  const read: string[] = [];
  await a.route("**/api/shop", (route) => {
    read.push(route.request().postDataJSON().url);
    return route.fulfill({ json: { name: "Hoodie Cursed Backprint", brand: "Bandshop", material: "Baumwolle", priceCents: 5990, color: "Schwarz", sku: "CB-1", gtin: null, variants: [], pictures: [candidates[1].picture] } });
  });
  const axe = async () => {
    await settled(a);
    expect((await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  };
  const before = sql("SELECT count(*) FROM app.items");

  await a.goto("/schrank?neu=1");
  await a.getByRole("link", { name: /Produkt online suchen/ }).click();
  const sheet = a.getByRole("dialog", { name: "Produkt online suchen" });
  await expect(sheet.getByRole("button", { name: "Online suchen" })).toBeDisabled();
  await sheet.getByLabel("Wonach suchen?").fill("Bandshop Cursed Hoodie");
  expect(asked).toEqual([]);
  await sheet.getByRole("button", { name: "Online suchen" }).click();
  await expect(sheet.getByRole("alert")).toContainText("bremst gerade");
  await expect(sheet.getByLabel("Wonach suchen?")).toHaveValue("Bandshop Cursed Hoodie");
  fail = false;
  await sheet.getByRole("button", { name: "Online suchen" }).click();
  await expect(sheet.getByText("4 Treffer.")).toBeVisible();
  // Without a photo there is nothing to compare, and nothing claims to be likely.
  expect(compared).toBe(0);
  await expect(sheet.getByText("Nicht verglichen")).toHaveCount(4);
  await axe();
  await sheet.getByRole("button", { name: /^Das ist es: Hoodie Cursed/ }).click();
  const link = a.getByRole("dialog", { name: "Teil aus einem Shop-Link" });
  await expect(link.getByLabel(/^Name/)).toHaveValue("Hoodie Cursed Backprint");
  expect(read).toEqual([candidates[1].url]);
  expect(sql("SELECT count(*) FROM app.items")).toBe(before);

  // From an own garment: the words come from what is known, the photo ranks the results.
  await a.goto("/schrank");
  await a.locator("[data-item]").last().click();
  await choose(a, "Online suchen");
  await expect(a.getByLabel("Wonach suchen?")).not.toHaveValue("");
  await a.getByRole("button", { name: "Online suchen" }).click();
  await expect(a.getByText("3 Treffer.")).toBeVisible();
  expect(compared).toBe(1);
  expect(asked.at(-1)!.itemId).toBeTruthy();
  const results = a.getByRole("region", { name: "Online-Suche" }).getByRole("listitem");
  await expect(results.first()).toContainText("Sehr wahrscheinlich");
  await expect(results.first()).toContainText("Rückenprint stimmen überein");
  await expect(a.getByText("T-Shirt Cursed")).toHaveCount(0);
  await axe();
  await results.first().scrollIntoViewIfNeeded();
  await a.screenshot({ path: ".data/e2e/online-search.png" });
  for (const [width, height] of [[320, 740], [1440, 900]] as const) {
    await a.setViewportSize({ width, height });
    await results.first().scrollIntoViewIfNeeded();
    expect(await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await a.screenshot({ path: `.data/e2e/online-search-${width}.png` });
  }
  await a.setViewportSize({ width: 390, height: 844 });
  await results.first().getByRole("button").click();
  await expect(a.getByText(/Artikel CB-1/)).toBeVisible();
  expect(read).toHaveLength(2);

  // From a garment on an outfit photo that is not stored yet: its part of the photo is compared. The mock reads the photo.
  expect(sent).not.toContain('name="photo"');
  await a.goto("/schrank?neu=outfit");
  sql(`UPDATE app.ai_settings SET base_url = '${address}'`);
  await a.getByTestId("outfit-photo").setInputFiles(file("outfit"));
  await a.getByRole("button", { name: "Senden und Teile finden" }).click();
  const pullover = a.getByRole("group", { name: "Strickpullover, offwhite", exact: true });
  await pullover.getByText("Neu", { exact: true }).click({ timeout: 30_000 });
  const sneaker = a.getByRole("group", { name: "Sneaker, rot", exact: true });
  await expect(a.getByRole("button", { name: /neue Teile online suchen/ })).toHaveCount(0);
  await sneaker.getByText("Neu", { exact: true }).click();
  // One action for all new garments. It says how many and what it may cost, and undecided ones are left out.
  const [searches, comparisons] = [asked.length, compared];
  await expect(a.getByText(/^Höchstens 6 Web-Suchen und 2 Bildvergleiche/)).toBeVisible();
  await a.getByRole("button", { name: "2 neue Teile online suchen" }).scrollIntoViewIfNeeded();
  await a.screenshot({ path: ".data/e2e/group-search.png" });
  await a.getByRole("button", { name: "2 neue Teile online suchen" }).click();
  await expect(sneaker.getByRole("button", { name: "3 Treffer ansehen" })).toBeVisible();
  await expect(pullover.getByRole("button", { name: "3 Treffer ansehen" })).toBeVisible();
  expect([asked.length - searches, compared - comparisons]).toEqual([2, 2]);
  expect(asked.slice(-2).map((q) => q.query).sort()).toEqual([expect.stringContaining("Laufgut Sneaker"), expect.stringContaining("Strickpullover offwhite")]);
  await a.screenshot({ path: ".data/e2e/group-search-done.png" });
  // The results outlive the closed sheet.
  await a.getByRole("button", { name: "Schließen" }).click();
  await a.getByRole("button", { name: /^Outfit-Foto: noch 3 Teile offen/ }).click();
  await pullover.getByRole("button", { name: "3 Treffer ansehen" }).click();
  await expect(pullover.getByLabel("Wonach suchen?")).toHaveValue(/Strickpullover offwhite/);
  await expect(pullover.getByText("3 Treffer.")).toBeVisible();
  expect(asked.at(-1)!.itemId).toBeNull();
  expect(sent).toContain('name="photo"');
  await axe();
  await pullover.getByText("3 Treffer.").scrollIntoViewIfNeeded();
  await a.screenshot({ path: ".data/e2e/online-search-piece.png" });
  await pullover.getByRole("button", { name: /^Das ist es: Hoodie Cursed/ }).click();
  await expect(pullover.getByLabel("Link zum Shop")).toHaveValue(candidates[1].url);
  await expect(pullover.getByRole("radio", { name: "Shopbild" })).toBeChecked();
  expect(sql("SELECT count(*) FROM app.items")).toBe(before);
  sql("UPDATE app.ai_settings SET base_url = 'https://api.openai.com/v1'");

  // The person can switch the search off.
  await a.goto("/einstellungen#ki");
  const off = a.getByRole("checkbox", { name: /^Online-Suche anbieten/ });
  await expect(a.getByRole("checkbox", { name: /^Gebrauchte Angebote einbeziehen/ })).toBeVisible();
  await off.scrollIntoViewIfNeeded();
  await a.screenshot({ path: ".data/e2e/online-search-settings.png" });
  sql(`UPDATE app.ai_settings SET product_search = false`);
  await a.goto("/schrank?neu=1");
  await expect(a.getByRole("link", { name: /Teil aus einem Shop-Link/ })).toBeVisible();
  await expect(a.getByRole("link", { name: /Produkt online suchen/ })).toHaveCount(0);
  sql(`UPDATE app.ai_settings SET product_search = true, base_url = '${address}'`);
  for (const path of ["**/api/products/search", "**/api/products/compare", "**/api/shop"]) await a.unroute(path);
});

test("a background goes away without AI where it is even, and with AI only on request", async () => {
  const png = await sharp({ create: { width: 600, height: 800, channels: 3, background: "#fdfdfd" } })
    .composite([{ input: Buffer.from('<svg width="600" height="800"><path d="M180 180h240l110 90-50 90-60-40v310H180V320l-60 40-50-90z" fill="#1f4d3a"/><circle cx="300" cy="400" r="50" fill="#fdfdfd"/></svg>') }]).png().toBuffer();
  const answer = await a.request.post("/api/items", { headers: { origin: new URL(a.url()).origin }, multipart: { uploadKey: crypto.randomUUID(), category: "top", photo: { name: "photo", mimeType: "image/png", buffer: png } } });
  const { itemId } = await answer.json();
  const variants = () => sql(`SELECT string_agg(v.variant || v.ai_edited, ',' ORDER BY v.variant) FROM app.media_variants v JOIN app.media m ON m.id = v.media_id WHERE m.item_id = '${itemId}'`);
  sql(`UPDATE app.items SET name = 'Logopullover' WHERE id = '${itemId}'`);
  await a.goto("/schrank");
  await a.getByRole("button", { name: "Logopullover" }).click();
  await choose(a, "Hintergrund entfernen");
  await expect(a.getByText("Nachher", { exact: true })).toBeVisible();
  await expect(a.getByRole("button", { name: "Freigestelltes Bild nehmen" })).toBeEnabled();
  // No picture model is set up, so nothing offers one, and looking stores nothing.
  await expect(a.getByRole("button", { name: /KI/ })).toHaveCount(0);
  expect(variants()).toBe("cardfalse,fullfalse,thumbfalse");
  await a.getByRole("heading", { name: "Hintergrund entfernen" }).scrollIntoViewIfNeeded();
  await settled(a);
  expect((await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await a.screenshot({ path: ".data/e2e/cutout.png" });
  await a.setViewportSize({ width: 1440, height: 900 });
  await a.screenshot({ path: ".data/e2e/cutout-1440.png" });
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByRole("button", { name: "Freigestelltes Bild nehmen" }).click();
  await expect(a.getByText("Das freigestellte Bild ist gespeichert.")).toBeVisible();
  expect(variants()).toBe("cardfalse,cutoutfalse,fullfalse,thumbfalse");
  await choose(a, "Originalfoto zeigen");
  await expect(a.getByText("Du siehst wieder dein Foto.")).toBeVisible();
  expect(variants()).toBe("cardfalse,fullfalse,thumbfalse");

  // With a picture model: a second button, a warning, and a mark on the result.
  const address = sql("SELECT base_url FROM app.ai_settings");
  sql("UPDATE app.ai_settings SET base_url = 'https://api.openai.com/v1', image_model = 'bild'");
  await a.reload();
  await choose(a, "Hintergrund entfernen");
  await expect(a.getByRole("button", { name: "Freigestelltes Bild nehmen" })).toBeEnabled();
  const cut = (await sharp({ create: { width: 200, height: 260, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([{ input: { create: { width: 120, height: 180, channels: 4, background: "#1f4d3a" } } }]).webp().toBuffer()).toString("base64");
  let fail = true;
  await a.route("**/cutout?ki=1", (route) => (fail ? route.fulfill({ status: 502, json: { error: "Dieses Modell stellt keine Bilder frei." } }) : route.fulfill({ json: { mediaId: sql(`SELECT id FROM app.media WHERE item_id = '${itemId}'`), picture: cut, aspect: 200 / 260 } })));
  await a.getByRole("button", { name: "Mit KI freistellen" }).click();
  await expect(a.getByRole("region", { name: "Hintergrund entfernen" }).getByRole("alert")).toContainText("stellt keine Bilder frei");
  await expect(a.getByRole("button", { name: "Freigestelltes Bild nehmen" })).toBeEnabled();
  fail = false;
  await a.getByRole("button", { name: "Mit KI freistellen" }).click();
  await expect(a.getByText("Nachher, von KI bearbeitet")).toBeVisible();
  await a.screenshot({ path: ".data/e2e/cutout-ai.png" });
  await a.getByRole("button", { name: "Freigestelltes Bild nehmen" }).click();
  await expect(a.getByText(/^Hintergrund von einer KI entfernt/)).toBeVisible();
  expect(variants()).toBe("cardfalse,cutouttrue,fullfalse,thumbfalse");
  await a.unroute("**/cutout?ki=1");
  sql(`UPDATE app.ai_settings SET base_url = '${address}', image_model = ''`);
  sql(`DELETE FROM app.items WHERE id = '${itemId}'`);
});

test("a rating checks the wardrobe, keeps what the person answers and knows the garment next time", async () => {
  const count = () => Number(sql("SELECT count(*) FROM app.items"));
  const before = count();
  const rate = async () => {
    await a.locator("input[type=file]").setInputFiles(file("outfit"));
    await a.getByText("Ausstellung", { exact: true }).click();
    await a.getByRole("button", { name: "Senden und beurteilen" }).click();
    await expect(a.getByRole("heading", { name: "Für: Ausstellung" })).toBeVisible({ timeout: 30_000 });
  };
  const check = a.getByRole("region", { name: "Wardrobe Check" }).first();
  const review = check.getByRole("button", { name: /Teile? prüfen$/ });
  await a.goto("/outfits/kritik");
  // Giving up leaves nothing behind and frees the form.
  mock.setMode("slow");
  await a.locator("input[type=file]").setInputFiles(file("outfit"));
  await a.getByText("Ausstellung", { exact: true }).click();
  await a.getByRole("button", { name: "Senden und beurteilen" }).click();
  await a.getByRole("button", { name: "Abbrechen" }).click();
  await expect(a.getByText(/^Abgebrochen/)).toBeVisible();
  mock.setMode("ok");

  await rate();
  await expect(a.getByText("Krempel die Ärmel einmal um.").first()).toBeVisible();
  await expect(review).toBeEnabled({ timeout: 30_000 });
  // Shopping ideas only for people who asked for them.
  await expect(a.getByText(/Ledergürtel/)).toHaveCount(0);
  expect(count()).toBe(before);
  await review.click();
  const card = (name: string) => a.getByRole("group", { name, exact: true });
  await card("Strickpullover, offwhite").getByText("Nie wieder fragen", { exact: true }).click();
  await card("Hose, dunkelblau").getByText("Habe ich schon", { exact: true }).click();
  await card("Hose, dunkelblau").getByRole("combobox").selectOption({ index: 1 });
  await card("Sneaker, rot").getByText("Neu", { exact: true }).click();
  const { violations } = await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => v.id)).toEqual([]);
  await a.screenshot({ path: ".data/e2e/wardrobe-check.png" });
  await a.getByRole("button", { name: "1 Teil speichern" }).click();
  await expect(a.getByText("1 Teil liegt jetzt im Closet.")).toBeVisible();
  expect(count()).toBe(before + 1);
  await a.getByRole("button", { name: "Fertig" }).click();
  await expect(review).toHaveCount(0);

  await rate();
  const wrong = check.getByRole("button", { name: "Sneaker, rot: stimmt nicht" });
  await expect(wrong).toBeVisible();
  // Every answer counted: nothing is unclear, so nothing is compared either.
  await expect(check.getByText("3 erkannt · 2 im Closet")).toBeVisible();
  await expect(check.getByRole("button", { name: /prüfen|verglichen/ })).toHaveCount(0);
  await a.setViewportSize({ width: 320, height: 740 });
  expect(await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await a.screenshot({ path: ".data/e2e/rating-320.png", fullPage: true });
  await a.setViewportSize({ width: 390, height: 844 });
  await wrong.click();
  await expect(review).toHaveText("1 Teil prüfen");

  await a.goto("/einstellungen#ki");
  await expect(a.getByText(/Tokens gesendet/)).toBeVisible();
  await a.goto("/einstellungen/memory");
  await a.getByRole("button", { name: "Wieder fragen" }).click();
  await expect(a.getByRole("heading", { name: "Nicht mehr nachfragen" })).toHaveCount(0);
  // Later tests rely on the wardrobe as it was.
  await a.goto("/schrank");
  await a.getByRole("button", { name: "Sneaker, rot" }).click();
  await choose(a, "Löschen");
  await a.getByRole("button", { name: "Endgültig löschen" }).click();
  await expect(a.getByRole("button", { name: "Sneaker, rot" })).toHaveCount(0);
});

test("a conversation keeps what is fixed, swaps one garment and learns only after a yes", async () => {
  const field = a.getByLabel("Nachricht an Noise AI");
  const send = async (text: string) => { await field.fill(text); await a.getByRole("button", { name: "Senden" }).click(); };
  const now = () => a.getByRole("list", { name: "Darüber sprecht ihr" }).getByRole("button");
  const names = () => now().evaluateAll((all) => all.map((e) => e.getAttribute("aria-label")!.replace(", bleibt", "")));
  const chats = () => sql("SELECT count(*) FROM app.chat_messages");
  mock.setMode("ok");
  await a.goto("/noise");
  await a.getByRole("button", { name: "Was soll ich heute anziehen?" }).click();
  await expect(a.getByRole("heading", { name: "Ruhig mit Akzent" })).toBeVisible({ timeout: 30_000 });
  await expect(now()).toHaveCount(3);
  // Attributes and text go to the provider, pictures never.
  expect(mock.requests.some((r) => r.hasImage)).toBe(false);

  const before = await names();
  await now().first().click();
  await a.getByRole("button", { name: "Behalten", exact: true }).click();
  await a.getByRole("button", { name: "Schließen" }).click();
  await a.getByRole("button", { name: "Andere Kombination" }).click();
  await expect(a.getByRole("log").getByText("Andere Kombination")).toBeVisible();
  await expect(field).toBeEnabled();
  await expect(a.getByRole("button", { name: "Senden" })).toBeVisible({ timeout: 30_000 });
  expect((await names())[0]).toBe(before[0]);
  await expect(now().first()).toHaveAccessibleName(/, bleibt$/);
  await a.screenshot({ path: ".data/e2e/chat.png" });

  await now().last().click();
  await a.getByRole("button", { name: "Anderes Teil vorschlagen" }).click();
  await expect(a.getByRole("log").getByText(/Tausch nur dieses Teil/)).toBeVisible();
  await expect(a.getByRole("button", { name: "Senden" })).toBeVisible({ timeout: 30_000 });
  expect((await names())[0]).toBe(before[0]);

  await a.getByRole("button", { name: "Merken", exact: true }).first().click();
  await expect(a.getByRole("button", { name: "Liegt unter Outfits" })).toBeVisible();

  await send("Ich trage nie enge Hosen.");
  await expect(a.getByText("Soll ich mir das merken?", { exact: false })).toBeVisible({ timeout: 30_000 });
  expect(sql("SELECT count(*) FROM app.memories WHERE confirmed")).toBe("0");
  await a.getByRole("button", { name: "Merken", exact: true }).last().click();
  await expect(a.getByText("Gespeichert.")).toBeVisible();
  expect(sql("SELECT count(*) FROM app.memories WHERE confirmed")).toBe("1");

  // A failure and giving up both return the question to the field and leave no half conversation.
  const kept = chats();
  mock.setMode("401");
  await send("Und mit Jacke?");
  await expect(a.getByRole("main").getByRole("alert")).toBeVisible({ timeout: 30_000 });
  await expect(field).toHaveValue("Und mit Jacke?");
  mock.setMode("slow");
  await a.getByRole("button", { name: "Senden" }).click();
  await expect(a.getByText("Noise AI antwortet …")).toBeVisible();
  await a.getByRole("button", { name: "Abbrechen" }).click();
  await expect(a.getByText(/^Abgebrochen/)).toBeVisible();
  await expect(field).toHaveValue("Und mit Jacke?");
  await expect.poll(chats).toBe(kept);
  mock.setMode("invented_ids");
  await a.getByRole("button", { name: "Senden" }).click();
  await expect(a.getByText("Der vorgeschlagene Look passte nicht", { exact: false })).toBeVisible({ timeout: 30_000 });
  mock.setMode("ok");

  // Survives a reload, and another account sees none of it.
  await a.reload();
  await expect(a.getByRole("log").getByText("Und mit Jacke?")).toBeVisible();
  expect((await a.request.post("/api/chat", { data: {}, headers: { origin: "https://evil.example" } })).status()).toBe(403);
  await a.setViewportSize({ width: 320, height: 568 });
  expect(await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await a.setViewportSize({ width: 390, height: 844 });
  // At a fixed place: halfway through, a button is cut by the input bar, which is no fault of the button.
  await a.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const { violations } = await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id} ${v.nodes.map((n) => `${n.html.slice(0, 200)} ${n.failureSummary}`).join(" | ")}`)).toEqual([]);

  // A rating leads into the conversation; opinions about answers are kept.
  await a.goto("/outfits/kritik");
  await a.locator("details").first().locator("summary").first().click();
  await a.getByRole("link", { name: "Dazu etwas fragen" }).first().click();
  await a.getByRole("button", { name: "Was ist die wichtigste Änderung?" }).click();
  await expect(a.getByRole("log").getByText("Was ist die wichtigste Änderung?")).toBeVisible();
  await expect(a.getByRole("button", { name: "Senden" })).toBeVisible({ timeout: 30_000 });
  expect(JSON.stringify(mock.requests.at(-1)!.body)).toContain("Krempel die Ärmel einmal um.");
  await a.getByRole("button", { name: "Antwort bewerten" }).last().click();
  await a.getByRole("group", { name: "War die Antwort hilfreich?" }).getByRole("button", { name: "Eher nicht" }).click();
  await a.getByRole("button", { name: "Zu allgemein" }).click();
  await expect.poll(() => sql("SELECT feedback->'reasons'->>0 FROM app.chat_messages WHERE feedback IS NOT NULL")).toBe("too_vague");
  await a.getByRole("button", { name: "Schließen" }).click();
});

test("inspiration pictures suggest preferences, and only agreed ones reach the profile", async () => {
  const styleOf = (key: string) => sql(`SELECT style->'${key}' FROM app.profiles WHERE style->'${key}' IS NOT NULL`);
  await a.goto("/stil");
  await a.getByRole("link", { name: /Aus Bildern ableiten/ }).click();
  await a.locator("input[type=file]").setInputFiles([file("outfit"), file("jacke"), file("kaputt")]);
  await a.getByText("Das gefällt mir", { exact: true }).click();
  const send = a.getByRole("button", { name: "Senden und Vorlieben finden" });
  const before = mock.requests.length;
  await send.click();
  await expect(a.getByText("Bild 3 kann dein Browser nicht lesen.", { exact: false })).toBeVisible();
  expect(mock.requests.length).toBe(before);
  await a.getByRole("button", { name: "Bild 3 entfernen" }).click();
  await send.click();
  await expect(a.getByRole("heading", { name: "Stimmt das?" })).toBeVisible({ timeout: 30_000 });
  // Both pictures went out in one request, and nothing is stored yet.
  expect(mock.requests.length).toBe(before + 1);
  await expect(a.getByRole("button", { name: /^Oversized/ })).toContainText("2/2");
  await expect(a.getByText("Erfunden")).toHaveCount(0);
  await a.setViewportSize({ width: 320, height: 740 });
  expect(await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze()).violations.map((v) => v.id)).toEqual([]);
  await a.setViewportSize({ width: 390, height: 844 });
  await a.screenshot({ path: ".data/e2e/inspiration.png", fullPage: true });

  // The answer was paid for, so it survives a look at another page.
  await a.getByRole("navigation", { name: "Hauptbereiche" }).getByRole("link", { name: "Noise AI", exact: true }).click();
  await expect(a).toHaveURL(/\/noise$/);
  await a.goBack();
  await a.getByRole("button", { name: /^Punk/ }).click();
  expect(styleOf("fitsTop")).not.toContain("Oversized");
  await a.getByRole("button", { name: /Angaben? übernehmen$/ }).click();
  await expect(a.getByText(/jetzt in deinem Profil/)).toBeVisible();
  expect(styleOf("fitsTop")).toContain("Oversized");
  expect(styleOf("styles")).not.toContain("Punk");
  expect(sql("SELECT count(*) FROM app.memories WHERE text LIKE 'Mag weite Hosen%'")).toBe("1");
});

test("an outfit photo that is still being read survives closing the sheet, and can be discarded", async () => {
  await a.goto("/schrank?neu=outfit");
  await a.getByTestId("outfit-photo").setInputFiles(file("outfit"));
  let release = () => {};
  const held = new Promise<void>((done) => { release = done; });
  await a.route("**/api/outfit-scan", async (route) => { await held; await route.continue(); });
  await a.getByRole("button", { name: "Senden und Teile finden" }).click();
  await a.getByRole("button", { name: "Schließen" }).click();
  await expect(a.getByRole("button", { name: "Outfit-Foto wird gelesen …" })).toBeVisible();
  release();
  await a.getByRole("button", { name: "Outfit-Foto: noch 3 Teile offen" }).click({ timeout: 30_000 });
  await a.getByRole("button", { name: "Ergebnis verwerfen" }).click();
  await a.getByRole("button", { name: "Verwerfen", exact: true }).click();
  await expect(a.getByTestId("outfit-photo")).toBeAttached();
  await a.getByRole("button", { name: "Schließen" }).click();
  await expect(a.getByRole("button", { name: /^Outfit-Foto/ })).toHaveCount(0);
  await a.unroute("**/api/outfit-scan");
});

test("the AI puts the looks of the day together, once a day, and the app steps in only when asked", async () => {
  const asked = () => mock.requests.filter((r) => /task\W+looks/.test(JSON.stringify(r.body))).length;
  const showsIdea = async (n: number) => {
    await a.getByRole("button", { name: "Warum?" }).click({ timeout: 30_000 });
    await expect(a.getByRole("dialog").getByText(`Die Farben passen zusammen, Idee ${n}.`)).toBeVisible();
    await expect(a.getByRole("dialog").getByText("Meinung deines KI-Anbieters", { exact: false })).toBeVisible();
    await a.keyboard.press("Escape");
    await expect(a.getByRole("dialog")).toHaveCount(0);
  };
  sql("UPDATE app.ai_settings SET rerank_enabled = true");
  sql("UPDATE app.day_plans SET current_look = NULL, ai_looks = NULL");
  // Without an answer the person decides what happens next. Nothing pretends to be the AI.
  mock.setMode("500");
  await a.goto("/");
  await expect(a.getByRole("heading", { name: "Noise AI hat gerade keinen Look" })).toBeVisible({ timeout: 30_000 });
  await expect(a.getByRole("list", { name: "Dein Look" })).toHaveCount(0);
  await a.getByRole("button", { name: "Ohne KI vorschlagen" }).click();
  await expect(a.getByRole("list", { name: "Dein Look" })).toBeVisible();
  await expect(a.getByRole("button", { name: "Neue Vorschläge" })).toHaveCount(0);

  mock.setMode("ok");
  const before = asked();
  await a.reload();
  await showsIdea(1);
  await a.reload();
  await showsIdea(1);
  expect(asked()).toBe(before + 1);

  await a.getByRole("button", { name: "Neue Vorschläge" }).click();
  await expect.poll(asked).toBe(before + 2);
  await expect(a.getByRole("button", { name: "Neue Vorschläge" })).toBeEnabled();
  await showsIdea(2);
  // Tomorrow is a day of its own.
  await a.goto("/?tag=morgen");
  await showsIdea(1);
  expect(asked()).toBe(before + 3);
});

test("the five parts of the app, the quick action and the way back", async () => {
  const nav = a.getByRole("navigation", { name: "Hauptbereiche" });
  await a.goto("/");
  for (const [label, path] of [["Closet", "/schrank"], ["Outfits", "/outfits"], ["Noise AI", "/noise"], ["Heute", "/"]] as const) {
    await nav.getByRole("link", { name: label, exact: true }).click();
    await expect(a).toHaveURL((u) => u.pathname === path);
    await expect(nav.locator("[aria-current=page]:visible")).toHaveText(label);
  }
  // The critique belongs to Noise AI, although its address starts with /outfits.
  await a.goto("/noise");
  await a.screenshot({ path: ".data/e2e/noise.png" });
  await a.goto("/outfits/kritik");
  await a.locator("details").first().locator("summary").first().click();
  await a.screenshot({ path: ".data/e2e/critique.png", fullPage: true });
  await expect(nav.locator("[aria-current=page]:visible")).toHaveText("Noise AI");

  // Opens on top of any page; the back gesture closes it and leaves the page as it was.
  await a.goto("/outfits");
  const sheet = a.getByRole("dialog", { name: "Neu" });
  await nav.getByRole("button", { name: "Neu" }).click();
  await expect(sheet).toBeVisible();
  await a.goBack();
  await expect(sheet).toBeHidden();
  await expect(a).toHaveURL(/\/outfits$/);
  await nav.getByRole("button", { name: "Neu" }).click();
  await sheet.getByRole("button", { name: "Schließen" }).click();
  await expect(a).toHaveURL(/\/outfits$/);
  await nav.getByRole("button", { name: "Neu" }).click();
  await sheet.getByRole("link", { name: /Outfit zusammenstellen/ }).click();
  await expect(a).toHaveURL(/\/outfits\/neu$/);
  await expect(sheet).toBeHidden();
  await a.goBack();
  await expect(a).toHaveURL(/\/outfits$/);
  await expect(sheet).toBeHidden();
});

test("the header shows the whole logo, or only the mark where the bar is too narrow", async () => {
  const home = a.getByRole("banner").getByRole("link", { name: "OUTFITNOISE, zur Startseite", exact: true });
  for (const [width, whole] of [[195, false], [320, true], [390, true], [430, true]] as const) {
    await a.setViewportSize({ width, height: 700 });
    await a.goto("/noise");
    await expect(home).toHaveCount(1);
    await expect(home.locator(".brand-logo:visible")).toHaveCount(1);
    await expect(home.locator(".brand-logo__word:visible")).toHaveCount(whole ? 1 : 0);
    const [logo, search] = [(await home.locator(".brand-logo:visible").boundingBox())!, (await a.getByRole("link", { name: "Closet durchsuchen" }).boundingBox())!];
    expect(logo.x + logo.width + 8, `logo and controls at ${width}`).toBeLessThanOrEqual(search.x);
  }
  await a.setViewportSize({ width: 390, height: 844 });
});

test("every tab keeps its place and the closet sorts", async () => {
  const nav = a.getByRole("navigation", { name: "Hauptbereiche" });
  await a.setViewportSize({ width: 390, height: 480 });
  await a.goto("/schrank");
  await a.evaluate(() => window.scrollTo(0, 260));
  await nav.getByRole("link", { name: "Outfits", exact: true }).click();
  await expect(a).toHaveURL(/\/outfits$/);
  await expect.poll(() => a.evaluate(() => window.scrollY)).toBe(0);
  await nav.getByRole("link", { name: "Closet", exact: true }).click();
  await expect(a).toHaveURL(/\/schrank$/);
  await expect.poll(() => a.evaluate(() => window.scrollY)).toBe(260);
  await nav.getByRole("link", { name: "Closet", exact: true }).click();
  await expect.poll(() => a.evaluate(() => window.scrollY)).toBe(0);
  await a.setViewportSize({ width: 390, height: 844 });

  await a.goto("/schrank?sortiert=oft");
  const counts = (await a.locator("[data-item]").allTextContents()).map((t) => Number(/(\d+)× getragen/.exec(t)?.[1] ?? 0));
  expect(Math.max(...counts)).toBeGreaterThan(0);
  expect(counts).toEqual([...counts].sort((x, y) => y - x));
});

test("leaving an unfinished outfit asks first", async () => {
  await a.goto("/outfits/neu");
  await a.getByRole("group", { name: "Was möchtest du wählen?" }).getByRole("button", { name: "Schuhe" }).click();
  await a.locator("main li button").first().click();
  const asked = a.waitForEvent("dialog");
  const leaving = a.reload().catch(() => {});
  const dialog = await asked;
  expect(dialog.type()).toBe("beforeunload");
  await dialog.accept();
  await leaving;
});

// One test per size: all of them together need almost as long as one test may take.
for (const [width, height] of [[320, 568], [375, 812], [390, 844], [412, 915], [430, 932], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]]) {
  test(`nothing is cut off or covered at ${width} x ${height}`, async () => {
    await a.setViewportSize({ width, height });
    for (const path of ["/", "/schrank", "/schrank?neu=1", "/schrank?neu=link", "/schrank?neu=suche", "/schrank/statistik", "/outfits", "/outfits/neu", "/outfits/kritik", "/noise", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/memory", "/stil", "/stil/inspiration", "/stil/fragen?schritt=du", "/stil/fragen?schritt=farben", "/stil/fragen?schritt=schnitt"]) {
      await a.goto(path);
      await expect(a.locator("h1")).toBeVisible();
      const at = `${path} at ${width}x${height}`;
      expect(await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), at).toBeLessThanOrEqual(0);
      if (path.includes("?")) continue;
      // At the very end of the page the last control must stand clear of everything that is fixed at the bottom.
      const covered = await a.evaluate(() => {
        window.scrollTo(0, document.documentElement.scrollHeight);
        const last = [...document.querySelectorAll<HTMLElement>("main a, main button, main summary")].filter((e) => e.checkVisibility() && !e.closest(".fixed")).at(-1);
        if (!last) return null;
        const r = last.getBoundingClientRect();
        const bars = [...document.querySelectorAll<HTMLElement>("nav, main .fixed")].filter((e) => getComputedStyle(e).position === "fixed").map((e) => e.getBoundingClientRect()).filter((b) => b.left < r.right && b.right > r.left);
        return bars.some((b) => b.top < r.bottom && b.bottom > r.top) ? last.textContent : null;
      });
      expect(covered, at).toBeNull();
    }
    await a.setViewportSize({ width: 390, height: 844 });
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`no accessibility violations (${scheme})`, async () => {
    await a.emulateMedia({ colorScheme: scheme });
    const check = async (name: string) => {
      await settled(a);
      // The whole page at once. Otherwise a target counts as too small when the bar at the bottom covers half of it by chance.
      await a.setViewportSize({ width: 390, height: Math.max(844, await a.evaluate(() => document.documentElement.scrollHeight)) });
      const { violations } = await new AxeBuilder({ page: a }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      expect(violations.map((v) => `${name}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`)).toEqual([]);
      await a.setViewportSize({ width: 390, height: 844 });
    };
    for (const path of ["/", "/schrank", "/schrank?neu=1", "/schrank?neu=link", "/schrank?neu=suche", "/schrank/statistik", "/outfits", "/outfits/neu", "/outfits/kritik", "/noise", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/memory", "/stil", "/stil/inspiration", "/stil/fragen?schritt=du", "/stil/fragen?schritt=farben", "/stil/fragen?schritt=schnitt"]) {
      await a.goto(path);
      await check(path);
    }
    await a.goto("/");
    await a.locator("[data-piece='shoes-0'] button").click();
    await check("swap tray");
    await a.getByRole("button", { name: "Schließen" }).click();
    await a.getByRole("button", { name: "Warum?" }).click();
    await check("reasons");
    await a.goto("/schrank");
    await a.locator("[data-item]").first().click();
    await choose(a, "Angaben ändern");
    await check("edit");
  });
}

test("no sideways scrolling and no small touch targets at 320 px or with 200 % text", async () => {
  await a.emulateMedia({ colorScheme: "light" });
  for (const [width, font] of [[320, "100%"], [360, "100%"], [320, "200%"], [390, "200%"], [768, "100%"], [1280, "100%"]] as const) {
    await a.setViewportSize({ width, height: 740 });
    for (const path of ["/", "/woche", "/schrank", "/outfits", "/outfits/neu", "/outfits/kritik", "/schrank/statistik", "/noise", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/memory", "/stil", "/stil/inspiration", "/stil/fragen?schritt=du", "/stil/fragen?schritt=farben", "/stil/fragen?schritt=ki"]) {
      await a.goto(path);
      await a.addStyleTag({ content: `html{font-size:${font}}` }).catch(() => {});
      await a.evaluate((f) => { document.documentElement.style.fontSize = f; }, font);
      const wide = await a.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(wide, `${path} at ${width} / ${font}`).toBeLessThanOrEqual(0);
    }
    if (font === "200%") {
      const over = await a.evaluate(() => [...document.querySelectorAll("nav ul > li")].filter((e) => e.getClientRects().length).flatMap((part) => {
        const place = part.getBoundingClientRect();
        return [...part.querySelectorAll("*")].map((e) => e.getBoundingClientRect()).filter((r) => r.width && (r.left < place.left - 1 || r.right > place.right + 1)).map((r) => `${part.textContent} ${Math.round(r.left)}-${Math.round(r.right)}`);
      }));
      expect(over, "a part of the bottom bar reaches into the next one").toEqual([]);
    }
    if (font === "100%") {
      await a.goto("/");
      const small = await a.evaluate(() => [...document.querySelectorAll<HTMLElement>("main button, nav a, nav button, header a, main a")].filter((e) => e.offsetParent && !e.closest("p")).map((e) => [e.textContent!.trim() || e.ariaLabel, e.getBoundingClientRect()] as const).filter(([, r]) => r.width > 1 && (r.width < 44 || r.height < 44)).map(([t, r]) => `${t} ${r.width}x${r.height}`));
      expect(small, `touch targets at ${width}`).toEqual([]);
    }
  }
  await a.setViewportSize({ width: 390, height: 844 });
});

test("signing out closes everything, also for the next person on this device", async () => {
  await a.goto("/einstellungen#konto");
  await a.getByRole("button", { name: "Abmelden", exact: true }).click();
  await expect(a).toHaveURL(/anmelden/);
  expect((await a.request.get(`${photoOfA}?variant=card`)).status()).toBe(404);
  await signIn(a, B);
  await expect(a.getByRole("heading", { name: "Fotografiere ein Teil, das du gern trägst" })).toBeVisible();
  const cached = await a.evaluate(async () => (await Promise.all((await caches.keys()).map(async (k) => (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname)))).flat());
  expect(cached.length).toBeGreaterThan(0);
  expect(cached.filter((p) => !p.startsWith("/_next/static/") && !p.startsWith("/icons/") && !["/offline.html", "/offline.de.html", "/manifest.webmanifest", "/locale", "/theme"].includes(p))).toEqual([]);
  // The only words about this device: in which language and in which look the offline page appears.
  expect(await a.evaluate(async () => (await caches.match("/locale"))?.text())).toBe("de");
  await a.context().setOffline(true);
  await a.goto("/schrank").catch(() => {});
  await expect(a.getByRole("heading", { name: "Keine Verbindung" })).toBeVisible();
  await a.context().setOffline(false);
});

test("deleting the account removes rows and files", async () => {
  await signIn(b, A).catch(() => {});
  const c = b;
  await c.context().clearCookies();
  await signIn(c, A);
  await c.goto("/einstellungen#konto");
  await c.getByRole("button", { name: "Konto löschen" }).click();
  await c.getByLabel("Zur Bestätigung dein Passwort").fill("wrong password");
  await c.getByRole("button", { name: "Konto endgültig löschen" }).click();
  await expect(c.getByText(/Es wurde nichts gelöscht/)).toBeVisible();
  await c.getByLabel("Zur Bestätigung dein Passwort").fill(A.password);
  await c.getByRole("button", { name: "Konto endgültig löschen" }).click();
  await expect(c).toHaveURL(/anmelden/);
  expect(sql("SELECT count(*) FROM app.items")).toBe("0");
  expect(testStack().compose("exec", "-T", "garderobe", "sh", "-c", "find /data/media -type f | wc -l").trim()).toBe("0");
  // Person B is the only one left and can invite from now on.
  expect(sql("SELECT role FROM auth.user".replace("auth.user", 'auth.\\"user\\"'))).toBe("operator");
});
