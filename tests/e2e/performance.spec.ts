// Lighthouse lab values of the reference routes, the median of several runs against ci/performance-budgets.json.
// Fixed conditions: Lighthouse defaults for a mid-range phone (simulated 4G, CPU slowed down 4 times), signed in, after one warm-up visit.
// These are lab values from one machine, not data of real people.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { chromium, expect, test, type BrowserContext } from "@playwright/test";
import lighthouse from "lighthouse";
import { personWithLook } from "./support";

type Budget = { public: boolean; scores: Record<string, number>; lcpMs: number; cls: number; tbtMs: number; scriptKb: number; styleKb: number };
const budgets: { routes: Record<string, Budget>; skipAudits: Record<string, string> } = JSON.parse(readFileSync("ci/performance-budgets.json", "utf8"));
const RUNS = 3;
/** Single runs on a shared machine differ by a factor of three. A median over a limit is measured again with two more runs each time, up to this many. A slow page stays over it. */
const MAX_RUNS = 9;
const PORT = 9333;
const OUT = "reports/ci/performance";
let context: BrowserContext;

test.describe.configure({ mode: "serial" });
test.beforeAll(async ({ baseURL }) => {
  // Lighthouse opens its own tab in the default browser context, so the session must live there.
  context = await chromium.launchPersistentContext(mkdtempSync(path.join(os.tmpdir(), "lighthouse-")), { args: [`--remote-debugging-port=${PORT}`], baseURL, locale: "de-DE" });
  await personWithLook(context.pages()[0] ?? await context.newPage(), "performance");
  mkdirSync(OUT, { recursive: true });
});
test.afterAll(async () => { await context?.close(); });

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
/** Bytes on the network for scripts and styles of one route, in a fresh context without cache, with the same session. */
async function delivered(baseURL: string, route: string) {
  const browser = await chromium.launch();
  const fresh = await browser.newContext({ baseURL, storageState: await context.storageState() });
  const page = await fresh.newPage();
  const sizes = { script: 0, stylesheet: 0 };
  const pending: Promise<void>[] = [];
  page.on("requestfinished", (request) => {
    const type = request.resourceType();
    if (type === "script" || type === "stylesheet") pending.push(request.sizes().then((s) => { sizes[type] += s.responseBodySize; }));
  });
  await page.goto(route, { waitUntil: "networkidle" });
  await Promise.all(pending);
  await browser.close();
  return { scriptKb: Math.round(sizes.script / 1024), styleKb: Math.round(sizes.stylesheet / 1024) };
}

for (const [route, budget] of Object.entries(budgets.routes)) {
  test(`${route} stays within its budget`, async ({ baseURL }) => {
    test.setTimeout(240_000);
    const categories = ["performance", "accessibility", "best-practices", ...(budget.public ? ["seo"] : [])];
    const runs: { scores: Record<string, number>; lcpMs: number; cls: number; tbtMs: number; benchmarkIndex: number }[] = [];
    const warmUp = context.pages()[0] ?? await context.newPage();
    await warmUp.goto(route);
    await warmUp.goto("about:blank"); // a second open copy of the app would share the processor with the measured one
    const tooSlow = () => median(runs.map((r) => r.tbtMs)) > budget.tbtMs || median(runs.map((r) => r.lcpMs)) > budget.lcpMs || median(runs.map((r) => r.scores.performance)) < budget.scores.performance;
    while (runs.length < RUNS || (runs.length < MAX_RUNS && (runs.length % 2 === 0 || tooSlow()))) {
      const result = await lighthouse(`${baseURL}${route}`, { port: PORT, output: "json", logLevel: "error", onlyCategories: categories, disableStorageReset: true, skipAudits: Object.keys(budgets.skipAudits) });
      expect(result?.lhr.runtimeError, "Lighthouse could not measure").toBeUndefined();
      const lhr = result!.lhr;
      runs.push({
        scores: Object.fromEntries(categories.map((c) => [c, Math.round((lhr.categories[c].score ?? 0) * 100)])),
        lcpMs: lhr.audits["largest-contentful-paint"].numericValue!, cls: lhr.audits["cumulative-layout-shift"].numericValue!, tbtMs: lhr.audits["total-blocking-time"].numericValue!,
        benchmarkIndex: lhr.environment.benchmarkIndex, // speed of the machine, to tell a slow machine from a slow page
      });
    }
    const measured = {
      scores: Object.fromEntries(categories.map((c) => [c, median(runs.map((r) => r.scores[c]))])),
      lcpMs: Math.round(median(runs.map((r) => r.lcpMs))), cls: Number(median(runs.map((r) => r.cls)).toFixed(3)), tbtMs: Math.round(median(runs.map((r) => r.tbtMs))),
      ...await delivered(baseURL!, route), // the same on every run, so it is measured once
    };
    writeFileSync(`${OUT}/${route.replaceAll("/", "_") || "_"}.json`, JSON.stringify({ route, runs, median: measured, budget }, null, 2));
    console.log(route, JSON.stringify({ ...measured, runs: runs.length, benchmarkIndex: Math.round(median(runs.map((r) => r.benchmarkIndex))) }));
    for (const c of categories) expect(measured.scores[c], `${route} ${c}`).toBeGreaterThanOrEqual(budget.scores[c]);
    expect(measured.lcpMs, `${route} LCP`).toBeLessThanOrEqual(budget.lcpMs);
    expect(measured.cls, `${route} CLS`).toBeLessThanOrEqual(budget.cls);
    expect(measured.tbtMs, `${route} TBT`).toBeLessThanOrEqual(budget.tbtMs);
    expect(measured.scriptKb, `${route}: no JavaScript file was measured, so the measurement is broken`).toBeGreaterThan(0);
    expect(measured.scriptKb, `${route} JavaScript`).toBeLessThanOrEqual(budget.scriptKb);
    expect(measured.styleKb, `${route} CSS`).toBeLessThanOrEqual(budget.styleKb);
  });
}
