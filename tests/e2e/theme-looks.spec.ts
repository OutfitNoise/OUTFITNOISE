// Every theme in light and dark on the real pages: readable for axe, nothing too wide. In the visual projects also compared with a picture.
import { AxeBuilder } from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { settled } from "../support/settled";
import { THEME_IDS } from "@/themes/registry";
import { noOverflow, personWithLook, t, wear, type Person } from "./support";

const ROUTES = ["/", "/woche", "/spaeter", "/schrank", "/schrank/statistik", "/outfits", "/outfits/kritik", "/outfits/nachbauen", "/noise", "/stil", "/einstellungen", "/einstellungen#alltag", "/einstellungen#ki", "/einstellungen#konto", "/einstellungen/erscheinungsbild", "/stil/fragen"];
const PICTURES = [["/", "heute"], ["/schrank", "closet"], ["/einstellungen/erscheinungsbild", "erscheinungsbild"]] as const;
let context: BrowserContext;
let page: Page;
let who: Person;
const visual = () => test.info().project.name.startsWith("theme-visual");
test.beforeAll(async ({ browser }) => {
  context = await browser.newContext({ reducedMotion: "reduce" });
  page = await context.newPage();
  who = await personWithLook(page, `looks ${test.info().project.name}`);
});
test.afterAll(async () => { await context?.close(); });

async function axe(where: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  expect.soft(violations.map((v) => `${where}: ${v.impact} ${v.id} ${v.nodes.slice(0, 4).map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`)).toEqual([]);
}

for (const theme of THEME_IDS) for (const mode of ["light", "dark"] as const) {
  test(`${theme} ${mode}`, async () => {
    test.setTimeout(120_000);
    wear(who, theme, mode);
    for (const [route, name] of visual() ? PICTURES : ROUTES.map((r) => [r, ""] as const)) {
      await page.goto(route);
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await settled(page);
      if (visual()) {
        await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
        // Photos under round corners come out one or two pixels different from run to run. A real change is always more than ten.
        await expect.soft(page).toHaveScreenshot(`${theme}-${mode}-${name}.png`, { maxDiffPixels: 10, maxDiffPixelRatio: undefined, mask: [page.getByText(/^(Mo|Di|Mi|Do|Fr|Sa|So|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\.?,? \d/)] });
      } else {
        await noOverflow(page, `${theme} ${mode} ${route}`);
        await axe(`${theme} ${mode} ${route}`);
      }
    }
    if (visual()) return;
    await page.goto("/schrank");
    await page.getByRole("button", { name: t("wardrobe.add") }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await settled(page);
    await axe(`${theme} ${mode} add sheet`);
  });
}
