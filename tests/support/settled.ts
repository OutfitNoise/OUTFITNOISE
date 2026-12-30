import type { Page } from "@playwright/test";

/** Waits until fonts are loaded, no animation runs and the network is quiet. Replaces fixed waiting times. */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(async (error: Error) => {
    if (error.name !== "TimeoutError") throw error;
    // Firefox sometimes never reports the end of a picture request that the page itself gave up. The page then decides:
    // everything it shows is loaded, and nothing arrived for half a second. Otherwise this fails.
    await page.waitForFunction(() => document.readyState === "complete" && [...document.images].every((image) => image.complete || image.loading === "lazy")
      && performance.now() - Math.max(0, ...performance.getEntriesByType("resource").map((entry) => (entry as PerformanceResourceTiming).responseEnd)) > 500, undefined, { timeout: 10_000 });
  });
  // Not an async function: Playwright does not wait for its answer and takes the promise itself for a yes.
  await page.waitForFunction(() => document.fonts.status === "loaded" && document.getAnimations().every((a) => a.playState !== "running"), undefined, { polling: "raf" });
}
