// Speed of the morning with 1,000 garments, against the production image:  pnpm seed --items 1000 --email perf@garderobe.test && pnpm test:perf
//
// Fixed before measuring:
//   Browser   Chromium headless, 390 x 844 at 3x, CPU slowed down 4 times, network 40 ms RTT / 10 Mbit/s down / 5 up
//   State     app open on "Schrank", signed in, code cached; photos are never cached (private, no-store)
//   Input     100 random days: occasion, weather, evening plan, sometimes a fixed garment. No AI provider is set up.
//   Clock     starts at the tap on "Heute", ends when the collage and both alternatives have every picture decoded
//   Failure   not finished within 10 s, or fewer than three looks
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { chromium } from "@playwright/test";
import { stack } from "../../ops/stack.mjs";
import { startWithDevData } from "../support/copy-dev-data.mts";
import { settled } from "../support/settled";

const RUNS = Number(process.env.RUNS ?? 100);
const [email, password] = readFileSync(".data/demo/perf.txt", "utf8").trim().split("\n");
const s = stack("garderobe-perf", 3330);
const sql = (query: string) => s.compose("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "${query}"`).trim();

if (!process.env.REUSE) startWithDevData(s, ".data/perf/backup");
const user = sql(`SELECT id FROM auth.\\"user\\" WHERE email = '${email}'`);
const pins = sql(`SELECT id FROM app.items WHERE user_id = '${user}' AND availability = 'available' AND NOT never_wear AND category IN ('pants','top','shoes') ORDER BY id LIMIT 60`).split("\n");
const day = sql("SELECT (now() AT TIME ZONE 'Europe/Berlin')::date");

// Small seeded generator, so that a second run measures the same days.
let seed = 20261219;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = <T,>(list: T[]) => list[Math.floor(random() * list.length)];
function newDay(allowPin = true) {
  const morning = Math.round(random() * 26 - 2);
  const weather = `jsonb_build_object('morning',${morning},'midday',${morning + Math.round(random() * 12)},'evening',${morning + 4},'rain',${random() < 0.4},'wind',${random() < 0.2})`;
  const pin = allowPin && random() < 0.4 ? `'${pick(pins)}'` : "NULL";
  sql(`DELETE FROM app.day_plans WHERE user_id = '${user}' AND day = '${day}'; INSERT INTO app.day_plans (user_id, day, occasion, evening_occasion, pinned_item_id, manual_weather) VALUES ('${user}', '${day}', '${pick(["work", "client", "casual"])}', ${random() < 0.5 ? "'culture'" : "NULL"}, ${pin}, ${weather})`);
}

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, locale: "de-DE", hasTouch: true })).newPage();
await page.addInitScript("globalThis.__name = (f) => f"); // tsx marks nested functions with this helper
const finished = () => page.waitForFunction(() => {
  const looks = document.querySelectorAll("[role=group][aria-label=Vorschläge] button");
  const pictures = [...document.querySelectorAll<HTMLImageElement>("[aria-label='Dein Look'] img, [role=group][aria-label=Vorschläge] img")];
  return looks.length >= 3 && pictures.length >= 9 && pictures.every((i) => i.complete && i.naturalWidth > 0);
}, undefined, { timeout: 10_000, polling: "raf" });
const signIn = async () => {
  await page.goto(`${s.url}/anmelden`);
  await page.getByLabel("E-Mail").fill(email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => u.pathname === "/");
};
newDay(false);
await signIn();
await finished();
const devtools = await page.context().newCDPSession(page);
await devtools.send("Network.enable");
await devtools.send("Network.emulateNetworkConditions", { offline: false, latency: 40, downloadThroughput: 10e6 / 8, uploadThroughput: 5e6 / 8 });
await devtools.send("Emulation.setCPUThrottlingRate", { rate: 4 });

const quantile = (list: number[], q: number) => Math.round([...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.ceil(q * list.length) - 1)]);
const summary = (list: number[]) => ({ n: list.length, p50: quantile(list, 0.5), p95: quantile(list, 0.95), max: Math.round(Math.max(...list)) });

const times: number[] = [], seen = new Set<string>();
let failed = 0;
for (let i = 0; i < RUNS; i++) {
  await page.goto(`${s.url}/schrank`);
  await page.locator("[data-item]").first().waitFor();
  await settled(page);
  newDay();
  await page.evaluate(() => document.querySelector("nav li a[href='/']")!.addEventListener("click", () => { (window as unknown as { tapped: number }).tapped = performance.now(); }, { capture: true, once: true }));
  await page.locator("nav li a[href='/']").first().click();
  try {
    await finished();
    times.push(await page.evaluate(() => performance.now() - (window as unknown as { tapped: number }).tapped));
    seen.add(await page.evaluate(() => [...document.querySelectorAll("[aria-label='Dein Look'] img")].map((x) => x.getAttribute("src")).join()));
  } catch {
    failed++;
    console.log("not finished:", (await page.locator("main").innerText()).slice(0, 200).replace(/\s+/g, " "));
  }
}

console.log("collage and alternatives", summary(times), "failed", failed);

// Local reaction to a swap: from the tap until the new shoes stand in the collage.
const swaps: number[] = [];
for (let i = 0; i < Math.min(RUNS, 100); i++) {
  if (i % 8 === 0) { newDay(false); await page.goto(s.url); await finished(); }
  const shoes = page.locator("[data-piece='shoes-0'] button");
  await shoes.click();
  const option = page.getByRole("dialog").getByRole("listitem").getByRole("button").first();
  await option.waitFor();
  swaps.push(await option.evaluate((button) => new Promise<number>((done) => {
    const now = () => document.querySelector("[data-piece='shoes-0'] img")?.getAttribute("src");
    const before = now(), start = performance.now();
    const look = () => (now() !== before ? done(performance.now() - start) : requestAnimationFrame(look));
    (button as HTMLElement).click();
    requestAnimationFrame(look);
  })));
  await settled(page);
}

const cold: number[] = [];
for (let i = 0; i < 5; i++) {
  newDay(false);
  s.compose("restart", "garderobe");
  for (;;) { try { if ((await fetch(`${s.url}/api/health`)).ok) break; } catch { /* starting */ } await new Promise((r) => setTimeout(r, 100)); }
  const start = performance.now();
  await page.goto(s.url);
  await finished();
  cold.push(performance.now() - start);
}
const report = {
  date: new Date().toISOString(), hardware: `${os.cpus()[0].model.trim()}, Docker Desktop on ${os.type()}`,
  garments: Number(sql(`SELECT count(*) FROM app.items WHERE user_id = '${user}'`)), goalMs: 1500,
  collageAndAlternatives: { ...summary(times), withinGoal: times.filter((t) => t <= 1500).length, failed, differentFirstLooks: seen.size },
  swapReaction: { ...summary(swaps), within100: swaps.filter((t) => t <= 100).length }, coldStart: summary(cold),
};
mkdirSync("docs/development/evidence", { recursive: true });
writeFileSync("docs/development/evidence/performance.json", JSON.stringify(report, null, 2) + "\n");
console.log(report);
await browser.close();
