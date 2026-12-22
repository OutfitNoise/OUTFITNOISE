import type { Page } from "@playwright/test";

/** Waits until fonts are loaded, no animation runs and the network is quiet. Replaces fixed waiting times. */
export async function settled(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.waitForFunction(async () => {
    await document.fonts.ready;
    return document.getAnimations().every((a) => a.playState !== "running");
  }, undefined, { polling: "raf" });
}
