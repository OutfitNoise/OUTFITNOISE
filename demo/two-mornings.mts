// The same morning twice, on the production image: first everything works, then AI, weather service and the favourite
// shoes fail.  pnpm seed && pnpm demo   -> docs/evidence/morgen-*.jpg and zwei-morgen.webm
import { readdirSync, readFileSync, renameSync, rmSync, mkdirSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import sharp from "sharp";
import { stack } from "../ops/stack.mjs";
import { startWithDevData } from "../tests/support/copy-dev-data.mts";
import { startMockProvider } from "../tests/support/mock-provider";
import { startMockWeather } from "../tests/support/mock-weather";

const [email, password] = readFileSync(".data/demo/login.txt", "utf8").trim().split("\n");
const s = stack("garderobe-demo", 3340);
const sql = (query: string) => s.compose("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "${query}"`).trim();
const provider = await startMockProvider({ port: 4010, host: "0.0.0.0" });
const weather = await startMockWeather(4011);
startWithDevData(s, ".data/demo/backup");
const user = sql(`SELECT id FROM auth.\\"user\\" WHERE email = '${email}'`);
const today = "(now() AT TIME ZONE 'Europe/Berlin')::date";
const trousers = sql(`SELECT id FROM app.items WHERE user_id = '${user}' AND name = 'Dunkelblaue Wollhose' LIMIT 1`);
sql(`INSERT INTO app.day_plans (user_id, day, occasion, evening_occasion, pinned_item_id) VALUES ('${user}', ${today}, 'client', 'culture', '${trousers}') ON CONFLICT (user_id, day) DO UPDATE SET manual_weather = NULL, current_look = NULL, pinned_item_id = excluded.pinned_item_id`);

const video = ".data/demo/video";
rmSync(video, { recursive: true, force: true });
mkdirSync("docs/evidence", { recursive: true });
const browser = await chromium.launch();
const size = { width: 390, height: 844 };
const device = (record = false) => browser.newContext({ viewport: size, deviceScaleFactor: 2, locale: "de-DE", timezoneId: "Europe/Berlin", hasTouch: true, ...(record ? { recordVideo: { dir: video, size } } : {}) });
async function signIn(page: Page) {
  await page.goto(`${s.url}/anmelden`);
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => u.pathname === "/");
}
const setup = await (await device()).newPage();
await signIn(setup);
await setup.goto(`${s.url}/einstellungen`);
await setup.getByLabel("Base-URL").fill("http://host.docker.internal:4010/v1");
await setup.getByLabel(/^API-Key/).fill("sk-demo-0123456789-DEMO");
await setup.getByLabel("Modell für Bilder").fill("mock-vision");
await setup.getByLabel(/^Modell für Text/).fill("mock-text");
await setup.getByText("Zusätzliche Outfit-Ideen").click();
await setup.getByRole("button", { name: "Verbindung testen" }).click();
await setup.getByText("Text: funktioniert.").waitFor();

const context = await device(true);
await context.addCookies(await setup.context().cookies());
const phone = await context.newPage();
const calm = (ms = 900) => phone.waitForTimeout(ms);
const frames: Buffer[] = [];
const shot = async () => { await calm(); frames.push(await phone.screenshot()); };
async function sheet(name: string) {
  const width = 390, gap = 24;
  const small = await Promise.all(frames.map((f) => sharp(f).resize(width).toBuffer()));
  await sharp({ create: { width: small.length * (width + gap) - gap, height: 844, channels: 3, background: "#ffffff" } })
    .composite(small.map((input, i) => ({ input, left: i * (width + gap), top: 0 }))).jpeg({ quality: 84 }).toFile(`docs/evidence/${name}.jpg`);
  frames.length = 0;
}
const shoes = phone.locator("[data-piece='shoes-0'] button");
const say = async (what: string) => console.log(what.padEnd(22), (await phone.locator("main").innerText()).replace(/\s*\n\s*/g, " | ").slice(0, 330));

await phone.goto(s.url);
await phone.waitForLoadState("networkidle");
await shot(); await say("1 all works");
await shoes.click();
await shot();
await phone.getByRole("dialog").getByRole("listitem").getByRole("button").nth(1).click();
await phone.waitForLoadState("networkidle");
await shot(); await say("1 shoes changed");
await phone.getByRole("button", { name: "Mittags" }).click();
await shot();
await phone.getByRole("button", { name: "Morgens" }).click();
await phone.getByRole("button", { name: "Heute getragen" }).click();
await phone.getByText("Für heute eingetragen").waitFor();
await shot();
await sheet("morgen-1-alles-funktioniert");

await phone.getByRole("button", { name: "Korrigieren" }).click();
await phone.getByRole("button", { name: "Heute getragen" }).waitFor();
// Second morning: provider silent, weather service broken with a three hour old forecast, shoes lent elsewhere.
provider.setMode("slow");
weather.state.down = true;
sql(`UPDATE app.forecasts SET fetched_at = now() - interval '3 hours' WHERE user_id = '${user}'`);
const start = Date.now();
await phone.reload();
await phone.getByRole("list", { name: "Dein Look" }).waitFor();
console.log(`second morning: look visible after ${Date.now() - start} ms`);
await shot(); await say("2 opened");
const favourite = (await shoes.locator("img").getAttribute("src"))!.match(/media\/([^?]+)/)![1];
const second = await (await device()).newPage();
await signIn(second);
await second.goto(`${s.url}/schrank?teil=${sql(`SELECT item_id FROM app.media WHERE id = '${favourite}'`)}`);
await second.getByRole("article").getByText("Verliehen", { exact: true }).click();
await second.waitForLoadState("networkidle");
await phone.getByRole("button", { name: "Heute getragen" }).click();
await phone.getByText(/Es wurde nichts eingetragen/).waitFor();
await shot(); await say("2 refused");
await phone.getByRole("button", { name: "Ersatz ansehen" }).click();
await phone.getByText(/sind verliehen\. Jetzt:/).waitFor();
await shot(); await say("2 what changed");
await phone.getByRole("button", { name: "Warum?" }).click();
await shot();
await phone.getByRole("button", { name: "Schließen" }).click();
await shoes.click();
await shot();
await phone.getByRole("button", { name: "Schließen" }).click();
await phone.getByRole("button", { name: "Heute getragen" }).click();
await phone.getByText("Für heute eingetragen").waitFor();
await shot(); await say("2 worn");
await sheet("morgen-2-alles-faellt-aus");
await context.close();
await browser.close();
renameSync(`${video}/${readdirSync(video)[0]}`, "docs/evidence/zwei-morgen.webm");
await provider.close();
await weather.close();
if (!process.env.KEEP_STACK) s.down();
process.exit(0);
