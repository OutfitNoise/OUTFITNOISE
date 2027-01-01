import { defineConfig, devices, type Project } from "@playwright/test";

/**
 * Runs against the tested build in a fresh local copy of the Coolify stack. In the pipeline `node ci/browser.mjs <job>` starts it from the
 * build artefact; by hand: docker build -t garderobe:0.1.0 . and pnpm test:e2e. Projects by pipeline job:
 *   e2e      phone (the full story), critical-* (core ways in Chromium desktop, Firefox desktop, WebKit phone), language (switching), themes (choosing a look), week-* (week planner), trips-* (journeys and packing lists), events-* (looks for a date), recreate-* (looks from a picture)
 *   visual   visual-* and theme-visual-* (screenshots in the pinned browser container), layout-* (edge sizes)
 *   a11y     a11y-* (axe and keyboard), theme-a11y-* (axe in every theme)
 *   performance  Lighthouse against ci/performance-budgets.json
 * The browser speaks German, in projects that end in -en English. `t()` in tests/e2e/support.ts gives the text of the project.
 */
const port = process.env.E2E_PORT ?? "3310";
const reports = process.env.PW_REPORTS ?? "reports/ci/playwright";
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };
const desktop = { viewport: { width: 1440, height: 900 } };
const size = (width: number, height: number, touch = width < 1024) => ({ viewport: { width, height }, hasTouch: touch });
// Screenshots come from the browser of the pinned Playwright image, so that fonts and rendering are the same on every machine.
const container = process.env.PW_BROWSER_WS ? { connectOptions: { wsEndpoint: process.env.PW_BROWSER_WS, exposeNetwork: "<loopback>" } } : {};
const extended = process.env.CI_EXTENDED === "1";
// Sign-up is limited to 10 in ten minutes per address. A project with its own address is another visitor, as the proxy would report it.
const visitor = (n: number) => ({ extraHTTPHeaders: { "x-forwarded-for": `10.0.0.${n}` } });
const english = (n: number) => ({ locale: "en-GB", ...visitor(n) });

const projects: Project[] = [
  { name: "phone", testMatch: "garderobe.spec.ts", use: { ...devices["Desktop Chrome"], ...phone } },
  { name: "critical-chromium-desktop", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...desktop } },
  { name: "critical-firefox-desktop", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Firefox"], ...desktop } },
  { name: "critical-webkit-phone", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...phone } },
  { name: "critical-chromium-phone-en", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...english(201) } },
  { name: "language", testMatch: "language.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...english(202) } },
  { name: "themes", testMatch: "themes.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(207) } },
  // Closet, details, occasions and style questions on both phone engines. Going back works differently in each of them.
  { name: "everyday-chromium-phone", testMatch: "everyday.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(221) } },
  // Only browsers built on Chromium can receive what other apps share.
  { name: "share", testMatch: "share.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(223) } },
  { name: "week-chromium-phone", testMatch: "week.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(224) } },
  { name: "week-webkit-desktop-en", testMatch: "week.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...desktop, ...english(225), trace: { mode: "retain-on-failure", screenshots: false } } },
  { name: "trips-chromium-phone", testMatch: "trips.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(226) } },
  { name: "trips-webkit-desktop-en", testMatch: "trips.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...desktop, ...english(227), trace: { mode: "retain-on-failure", screenshots: false } } },
  { name: "events-chromium-phone", testMatch: "events.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(228) } },
  { name: "events-webkit-desktop-en", testMatch: "events.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...desktop, ...english(229), trace: { mode: "retain-on-failure", screenshots: false } } },
  { name: "recreate-chromium-phone", testMatch: "recreate.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...phone, ...visitor(230) } },
  { name: "recreate-webkit-desktop-en", testMatch: "recreate.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...desktop, ...english(231), trace: { mode: "retain-on-failure", screenshots: false } } },
  { name: "everyday-webkit-phone", testMatch: "everyday.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...phone, ...visitor(222) } },
  // Six themes, light and dark: German on the phone, English on the desktop. The weekly run adds the other half and more sizes.
  { name: "theme-visual-phone", testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Chrome"], ...phone, ...container, ...visitor(208) } },
  { name: "theme-visual-desktop-en", testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop, ...container, ...english(209) } },
  { name: "theme-a11y-phone", testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Chrome"], ...phone, ...visitor(214) } },
  { name: "theme-a11y-desktop-en", testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop, ...english(215) } },
  { name: "visual-phone", testMatch: "visual.spec.ts", use: { ...devices["Desktop Chrome"], ...phone, ...container } },
  { name: "visual-desktop", testMatch: "visual.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop, ...container } },
  { name: "visual-phone-en", testMatch: "visual.spec.ts", use: { ...devices["Desktop Chrome"], ...phone, ...container, ...english(203) } },
  { name: "visual-desktop-en", testMatch: "visual.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop, ...container, ...english(204) } },
  ...([[320, 568], [768, 1024], [1024, 768]] as const).map(([w, h]) => ({ name: `layout-${w}x${h}`, testMatch: "layout.spec.ts", use: { ...devices["Desktop Chrome"], ...size(w, h) } })),
  // English on the smallest and on a large phone, on a tablet and on a laptop.
  ...([[320, 568], [430, 932], [768, 1024], [1440, 900]] as const).map(([w, h], i) => ({ name: `layout-${w}x${h}-en`, testMatch: "layout.spec.ts", use: { ...devices["Desktop Chrome"], ...size(w, h), ...english(210 + i) } })),
  { name: "a11y-phone", testMatch: "a11y.spec.ts", use: { ...devices["Desktop Chrome"], ...phone } },
  { name: "a11y-desktop", testMatch: "a11y.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop } },
  { name: "a11y-phone-en", testMatch: "a11y.spec.ts", use: { ...devices["Desktop Chrome"], ...phone, ...english(205) } },
  { name: "a11y-desktop-en", testMatch: "a11y.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop, ...english(206) } },
  { name: "performance", testMatch: "performance.spec.ts", use: { ...devices["Desktop Chrome"] } },
];
// Every week and before a release: every engine on more sizes, portrait and landscape.
// The film strip of the trace slows WebKit down from 1 to 18 seconds per page in a large window, so its trace goes without. Failures still have a screenshot.
if (extended) {
  projects.push({ name: "theme-extended-phone-en", testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Safari"], ...phone, ...english(216), trace: "off" } });
  projects.push({ name: "theme-extended-desktop", testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Firefox"], ...desktop, ...visitor(217) } });
  for (const [i, [w, h]] of ([[320, 568], [768, 1024], [1920, 1080]] as const).entries()) projects.push({ name: `theme-extended-${w}x${h}`, testMatch: "theme-looks.spec.ts", use: { ...devices["Desktop Chrome"], ...size(w, h), ...visitor(218 + i) } });
  const sizes = [[375, 812], [412, 915], [430, 932], [1280, 800], [1920, 1080], [844, 390]] as const;
  for (const [engine, device] of [["chromium", "Desktop Chrome"], ["firefox", "Desktop Firefox"], ["webkit", "Desktop Safari"]] as const) {
    for (const [w, h] of sizes) {
      projects.push({ name: `extended-${engine}-${w}x${h}`, testMatch: ["layout.spec.ts", "critical.spec.ts"], dependencies: ["phone"], use: { ...devices[device], ...size(w, h), ...visitor(projects.length), ...(engine === "webkit" ? { trace: { mode: "retain-on-failure" as const, screenshots: false } } : {}) } });
    }
  }
}

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: 1,
  fullyParallel: false,
  forbidOnly: true,
  // One retry only for diagnosis: a test that passes on the retry still fails the run.
  retries: process.env.CI ? 1 : 0,
  failOnFlakyTests: true,
  timeout: 60_000,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0, threshold: 0.1, animations: "disabled", caret: "hide", scale: "css" } },
  snapshotPathTemplate: "tests/e2e/__screenshots__/{projectName}/{arg}{ext}",
  updateSnapshots: "none",
  reporter: [["list"], ["json", { outputFile: `${reports}/results.json` }], ["junit", { outputFile: `${reports}/junit.xml` }], ["html", { outputFolder: `${reports}/html`, open: "never" }]],
  outputDir: `${reports}/output`,
  use: { actionTimeout: 10_000, baseURL: `http://localhost:${port}`, locale: "de-DE", timezoneId: "Europe/Berlin", trace: "retain-on-failure", screenshot: "only-on-failure", ...phone },
  projects,
});
