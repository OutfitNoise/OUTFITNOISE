// Browser jobs of the pipeline. Each starts the tested build artefact, never a new build.
//   node ci/browser.mjs e2e|visual|a11y|performance [project …] [--update]     only some projects of the job by name
// Two of them side by side on one machine: give the second one its own port, for example E2E_PORT=3311.
import { execFileSync, spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { verify } from "./artifact.mjs";
import { isMain, IMAGES } from "./util.mjs";

export const JOBS = {
  e2e: ["phone", "critical-chromium-desktop", "critical-firefox-desktop", "critical-webkit-phone", "critical-chromium-phone-en", "language", "themes", "everyday-chromium-phone", "everyday-webkit-phone"],
  visual: ["theme-visual-phone", "theme-visual-desktop-en", "visual-phone", "visual-desktop", "visual-phone-en", "visual-desktop-en", "layout-320x568", "layout-768x1024", "layout-1024x768", "layout-320x568-en", "layout-430x932-en", "layout-768x1024-en", "layout-1440x900-en"],
  a11y: ["a11y-phone", "a11y-desktop", "a11y-phone-en", "a11y-desktop-en", "theme-a11y-phone", "theme-a11y-desktop-en"],
  performance: ["performance"],
};
const REPORTS = process.env.E2E_PORT ? `reports/ci/playwright-${process.env.E2E_PORT}` : "reports/ci/playwright";
const EXTENDED = ["chromium", "firefox", "webkit"].flatMap((e) => ["375x812", "412x915", "430x932", "1280x800", "1920x1080", "844x390"].map((s) => `extended-${e}-${s}`)).concat(["phone-en", "desktop", "320x568", "768x1024", "1920x1080"].map((s) => `theme-extended-${s}`));
// Node itself, without npx and a shell, so that no argument is ever read by a shell.
const node = (args, env) => spawnSync(process.execPath, args, { stdio: "inherit", env: { ...process.env, ...env } }).status;

/** The pinned Playwright browser in a container, for screenshots that look the same on every machine. */
function browserServer() {
  const name = `outfitnoise-browser-${process.pid}`;
  const version = IMAGES.playwright.match(/:v([\d.]+)-/)[1];
  execFileSync("docker", ["run", "-d", "--rm", "--name", name, "--init", "--ipc=host", "-p", "127.0.0.1::3000", "--user", "pwuser", "--workdir", "/home/pwuser", IMAGES.playwright,
    "/bin/sh", "-c", `npx -y playwright@${version} run-server --port 3000 --host 0.0.0.0`], { stdio: ["ignore", "ignore", "inherit"] });
  const port = execFileSync("docker", ["port", name, "3000/tcp"], { encoding: "utf8" }).split("\n")[0].split(":").at(-1);
  return { ws: `ws://127.0.0.1:${port}/`, stop: () => spawnSync("docker", ["stop", "-t", "2", name]) };
}

async function waitFor(ws) {
  const url = ws.replace("ws://", "http://");
  for (let i = 0; i < 120; i++) {
    try { await fetch(url); return; } catch { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error("The browser container is not ready");
}

export async function run(job, { update = false, only = [] } = {}) {
  const all = [...(JOBS[job] ?? []), ...(job === "e2e" && process.env.CI_EXTENDED === "1" ? EXTENDED : [])];
  const projects = only.length ? all.filter((p) => only.includes(p)) : all;
  if (!projects.length || (only.length && projects.length !== only.length)) throw new Error(`Unknown job or project: ${[job, ...only].join(" ")}`);
  const image = await verify();
  rmSync(REPORTS, { recursive: true, force: true });
  const server = job === "visual" ? browserServer() : null;
  try {
    if (server) await waitFor(server.ws);
    const status = node(["node_modules/@playwright/test/cli.js", "test", ...projects.flatMap((p) => ["--project", p]), ...(update ? ["--update-snapshots", "changed"] : [])], { GARDEROBE_IMAGE: image, PW_REPORTS: REPORTS, PW_BROWSER_WS: server?.ws ?? "" });
    if (update) return status;
    const report = node(["ci/check-report.mjs", "playwright", `${REPORTS}/results.json`, ...projects]);
    return status || report;
  } finally {
    server?.stop();
  }
}

if (isMain(import.meta.url)) {
  try { process.exitCode = await run(process.argv[2], { update: process.argv.includes("--update"), only: process.argv.slice(3).filter((a) => !a.startsWith("--")) }); } catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; }
}
