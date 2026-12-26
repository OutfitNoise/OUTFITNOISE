// One place for the commands of every pipeline job. GitHub Actions and the local runs use the same list.
//   node ci/run.mjs <job>     one job, for example quality
//   node ci/run.mjs <job> <part>   one part of a browser job, see PARTS in ci/browser.mjs
//   node ci/run.mjs quick     format, lint, types, languages, documents and the unit tests touched by local changes
//   node ci/run.mjs full      all 15 jobs in the order of the pipeline (needs Docker; about 30 minutes)
import { spawnSync } from "node:child_process";
import { mkdirSync, rmSync } from "node:fs";
import { partsOf } from "./browser.mjs";
import { isMain, mergeBase } from "./util.mjs";

const IMAGES = "ci/tools.json";
const vitest = (project) => [
  `npx vitest run --project ${project} --coverage.enabled --coverage.reportsDirectory=reports/ci/${project}/coverage --reporter=default --reporter=junit --outputFile.junit=reports/ci/${project}/junit.xml --reporter=blob --outputFile.blob=reports/ci/blob/${project}.json`,
  `node ci/check-report.mjs junit reports/ci/${project}/junit.xml ${{ unit: 200, db: 80, integration: 100 }[project]}`,
];
const docker = (image, args) => `node -e "const t=require('./${IMAGES}');process.stdout.write(t['${image}'])" | xargs -I{} docker run --rm -v "$(pwd -W 2>/dev/null || pwd):/repo:ro" -w /repo {} ${args}`;

/** Job ID -> commands. The order inside a job matters, the jobs run in the order of the pipeline graph. */
export const JOBS = {
  validate: [
    "node ci/check-repo.mjs",
    "node ci/compose-check.mjs",
    docker("actionlint", "-color"),
    docker("shellcheck", "--severity=style scripts/setup.sh ops/backup.sh ops/restore.sh"),
    docker("hadolint", "hadolint --failure-threshold style Dockerfile ci/harness.Dockerfile"),
    "node ci/check-tests.mjs",
  ],
  quality: ["npx eslint --max-warnings 0 .", "npx next typegen", "npx tsc --noEmit", "npx knip --no-progress", "node ci/check-code.mjs", "node ci/check-themes.mjs", "node ci/check-i18n.mjs", "node ci/check-docs.mjs"],
  security: ["node ci/check-security.mjs secrets dependencies licences sast"],
  unit: vitest("unit"),
  database: vitest("db"),
  integration: vitest("integration"),
  coverage: [
    "node ci/check-tests.mjs --blobs unit db integration",
    "npx vitest run --merge-reports=reports/ci/blob --coverage.enabled --reporter=dot",
    "node ci/check-coverage.mjs",
  ],
  build: ["node ci/artifact.mjs build"],
  e2e: ["node ci/browser.mjs e2e"],
  visual: ["node ci/browser.mjs visual"],
  a11y: ["node ci/browser.mjs a11y"],
  performance: ["node ci/browser.mjs performance"],
  image: ["node ci/artifact.mjs image"],
  smoke: ["node ci/smoke.mjs"],
  scan: ["node ci/scan.mjs"],
};
export const ORDER = Object.keys(JOBS);

function sh(command) {
  // Git Bash on Windows, sh elsewhere. pipefail, so that a failing step in a pipe fails the job.
  const run = spawnSync("bash", ["-o", "pipefail", "-ec", command], { stdio: "inherit", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
  return run.status ?? 1;
}

export function runJob(job, part) {
  if (part && !partsOf(job)?.[part]) { console.error(`✗ ${job} has no part ${part}`); return 2; }
  const started = Date.now();
  console.log(`\n▶ ${job}${part ? ` ${part}` : ""}`);
  if (["unit", "db", "database", "integration"].includes(job)) rmSync(`reports/ci/${job === "database" ? "db" : job}`, { recursive: true, force: true });
  mkdirSync("reports/ci", { recursive: true });
  for (const command of JOBS[job]) {
    const status = sh(part ? `${command} ${part}` : command);
    if (status !== 0) { console.error(`✗ ${job} after ${Math.round((Date.now() - started) / 1000)} s: ${command}`); return status; }
  }
  console.log(`✓ ${job} in ${Math.round((Date.now() - started) / 1000)} s`);
  return 0;
}

/** Unit tests of the files changed since the target branch, plus format, lint, types and languages. */
function quick() {
  const base = mergeBase();
  const steps = ["node ci/check-repo.mjs", "npx eslint --max-warnings 0 .", "npx next typegen", "npx tsc --noEmit", "node ci/check-code.mjs", "node ci/check-themes.mjs", "node ci/check-i18n.mjs", "node ci/check-docs.mjs", `npx vitest run --project unit --changed ${base}`];
  for (const command of steps) if (sh(command) !== 0) return 1;
  return 0;
}

if (isMain(import.meta.url)) {
  const [what, part] = process.argv.slice(2);
  if (what === "quick") process.exitCode = quick();
  else if (what === "full") {
    rmSync("reports/ci", { recursive: true, force: true });
    for (const job of ORDER) { const status = runJob(job); if (status) { process.exitCode = status; break; } }
  } else if (JOBS[what]) process.exitCode = runJob(what, part);
  else { console.error(`node ci/run.mjs quick|full|${ORDER.join("|")}`); process.exitCode = 2; }
}
