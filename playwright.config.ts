import { defineConfig, devices, type Project } from "@playwright/test";

/**
 * Runs against the tested build in a fresh local copy of the Coolify stack. In the pipeline `node ci/browser.mjs <job>` starts it from the
 * build artefact; by hand: docker build -t garderobe:0.1.0 . and pnpm test:e2e. Projects by pipeline job:
 *   e2e      phone (the full story), critical-* (core ways in Chromium desktop, Firefox desktop, WebKit phone)
 *   visual   visual-* (screenshots in the pinned browser container), layout-* (edge sizes)
 *   a11y     a11y-* (axe and keyboard)
 *   performance  Lighthouse against ci/performance-budgets.json
 */
const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };
const desktop = { viewport: { width: 1440, height: 900 } };
const size = (width: number, height: number, touch = width < 1024) => ({ viewport: { width, height }, hasTouch: touch });
// Screenshots come from the browser of the pinned Playwright image, so that fonts and rendering are the same on every machine.
const container = process.env.PW_BROWSER_WS ? { connectOptions: { wsEndpoint: process.env.PW_BROWSER_WS, exposeNetwork: "<loopback>" } } : {};
const extended = process.env.CI_EXTENDED === "1";

const projects: Project[] = [
  { name: "phone", testMatch: "garderobe.spec.ts", use: { ...devices["Desktop Chrome"], ...phone } },
  { name: "critical-chromium-desktop", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Chrome"], ...desktop } },
  { name: "critical-firefox-desktop", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Firefox"], ...desktop } },
  { name: "critical-webkit-phone", testMatch: "critical.spec.ts", dependencies: ["phone"], use: { ...devices["Desktop Safari"], ...phone } },
  { name: "visual-phone", testMatch: "visual.spec.ts", use: { ...devices["Desktop Chrome"], ...phone, ...container } },
  { name: "visual-desktop", testMatch: "visual.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop, ...container } },
  ...([[320, 568], [768, 1024], [1024, 768]] as const).map(([w, h]) => ({ name: `layout-${w}x${h}`, testMatch: "layout.spec.ts", use: { ...devices["Desktop Chrome"], ...size(w, h) } })),
  { name: "a11y-phone", testMatch: "a11y.spec.ts", use: { ...devices["Desktop Chrome"], ...phone } },
  { name: "a11y-desktop", testMatch: "a11y.spec.ts", use: { ...devices["Desktop Chrome"], ...desktop } },
  { name: "performance", testMatch: "performance.spec.ts", use: { ...devices["Desktop Chrome"] } },
];
// Every week and before a release: every engine on more sizes, portrait and landscape.
// Sign-up is limited to 10 in ten minutes per address. Each project is another visitor, so it brings its own address, as the proxy would report it.
// The film strip of the trace slows WebKit down from 1 to 18 seconds per page in a large window, so its trace goes without. Failures still have a screenshot.
if (extended) {
  const sizes = [[375, 812], [412, 915], [430, 932], [1280, 800], [1920, 1080], [844, 390]] as const;
  for (const [engine, device] of [["chromium", "Desktop Chrome"], ["firefox", "Desktop Firefox"], ["webkit", "Desktop Safari"]] as const) {
    for (const [w, h] of sizes) {
      projects.push({ name: `extended-${engine}-${w}x${h}`, testMatch: ["layout.spec.ts", "critical.spec.ts"], dependencies: ["phone"], use: { ...devices[device], ...size(w, h), extraHTTPHeaders: { "x-forwarded-for": `10.0.0.${projects.length}` }, ...(engine === "webkit" ? { trace: { mode: "retain-on-failure" as const, screenshots: false } } : {}) } });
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
  reporter: [["list"], ["json", { outputFile: "reports/ci/playwright/results.json" }], ["junit", { outputFile: "reports/ci/playwright/junit.xml" }], ["html", { outputFolder: "reports/ci/playwright/html", open: "never" }]],
  outputDir: "reports/ci/playwright/output",
  use: { actionTimeout: 10_000, baseURL: "http://localhost:3310", locale: "de-DE", timezoneId: "Europe/Berlin", trace: "retain-on-failure", screenshot: "only-on-failure", ...phone },
  projects,
});
