import { defineConfig, devices } from "@playwright/test";

/** Runs against the production image in a fresh local copy of the Coolify stack. Build it first: docker build -t garderobe:0.1.0 . */
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  reporter: [["list"], ["json", { outputFile: "test-results/e2e.json" }]],
  use: { actionTimeout: 10_000, baseURL: "http://localhost:3310", locale: "de-DE", timezoneId: "Europe/Berlin", trace: "retain-on-failure", viewport: { width: 390, height: 844 }, hasTouch: true },
  projects: [{ name: "phone", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, hasTouch: true } }],
});
