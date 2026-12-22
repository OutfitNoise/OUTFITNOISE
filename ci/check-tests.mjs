// Is the test configuration valid? Every project finds tests, and every coverage job left its raw data.
//   node ci/check-tests.mjs              lists the tests of every Vitest and Playwright project without running them
//   node ci/check-tests.mjs --blobs a b  the blob reports of the named Vitest projects exist and are not empty
import { execSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { JOBS } from "./browser.mjs";
import { finish, isMain } from "./util.mjs";

const VITEST = ["unit", "db", "integration"];

if (isMain(import.meta.url)) {
  const problems = [];
  const blobs = process.argv.indexOf("--blobs");
  if (blobs > 0) {
    for (const project of process.argv.slice(blobs + 1)) {
      const file = `reports/ci/blob/${project}.json`;
      if (!existsSync(file) || statSync(file).size < 100) problems.push(`${file} fehlt oder ist leer. Der Job ${project === "db" ? "database" : project} muss ihn liefern.`);
    }
    finish(problems, "Rohdaten aller Testjobs sind vollständig.");
  } else {
    for (const project of VITEST) {
      const list = execSync(`npx vitest list --project ${project} --json`, { encoding: "utf8", maxBuffer: 1 << 26, stdio: ["ignore", "pipe", "pipe"] });
      const count = JSON.parse(list).length;
      if (!count) problems.push(`Vitest-Projekt ${project} findet keine Tests`);
      else console.log(`${project}: ${count} Tests`);
    }
    const projects = Object.values(JOBS).flat();
    const list = JSON.parse(execSync(`npx playwright test --list --reporter=json ${projects.map((p) => `--project ${p}`).join(" ")}`, { encoding: "utf8", maxBuffer: 1 << 26 }));
    const counts = new Map();
    const walk = (suite) => { for (const spec of suite.specs ?? []) for (const t of spec.tests) counts.set(t.projectName, (counts.get(t.projectName) ?? 0) + 1); for (const s of suite.suites ?? []) walk(s); };
    for (const suite of list.suites ?? []) walk(suite);
    for (const project of projects) if (!counts.get(project)) problems.push(`Playwright-Projekt ${project} findet keine Tests`);
    console.log(`Playwright: ${[...counts].map(([p, n]) => `${p} ${n}`).join(", ")}`);
    finish(problems, "Testkonfiguration gültig.");
  }
}
