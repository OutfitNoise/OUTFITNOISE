// A test job only counts with a complete, valid report: at least one test, no failure, no skip, no flaky test, every expected project.
//   node ci/check-report.mjs junit <file> <min tests>
//   node ci/check-report.mjs playwright <results.json> <project> [<project> …]
//   node ci/check-report.mjs parts <folder>   the downloaded reports of every part of every split job (reports-<job>-<part>) exist and are complete
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { PARTS, partsOf } from "./browser.mjs";
import { finish, isMain } from "./util.mjs";

/** Skips that only exist on Windows, because the test needs a Unix file system. Everything else must run. */
const PLATFORM_SKIP = /\(Linux and macOS only\)/;

export function checkJunit(xml, min, platform = process.platform) {
  const root = xml.match(/<testsuites\b[^>]*>/)?.[0];
  if (!root) return ["The JUnit report is empty or invalid"];
  const count = (name) => Number(root.match(new RegExp(`\\b${name}="(\\d+)"`))?.[1] ?? NaN);
  const [tests, failures, errors] = [count("tests"), count("failures"), count("errors")];
  const skipped = [...xml.matchAll(/<testcase\b[^>]*name="([^"]*)"[^>]*>\s*<skipped/g)].map((m) => m[1]).filter((name) => !(platform === "win32" && PLATFORM_SKIP.test(name)));
  const problems = [];
  if (!Number.isFinite(tests) || tests < min) problems.push(`${Number.isFinite(tests) ? tests : "no"} tests in the report, expected at least ${min}`);
  if (failures || errors) problems.push(`${failures + errors} tests failed`);
  if (skipped.length) problems.push(`${skipped.length} tests skipped: ${skipped.slice(0, 5).join("; ")}`);
  return problems;
}

export function checkPlaywright(report, projects) {
  const problems = [];
  const { stats } = report;
  if (!stats) return ["The Playwright report is empty or invalid"];
  if (stats.unexpected) problems.push(`${stats.unexpected} browser tests failed`);
  if (stats.flaky) problems.push(`${stats.flaky} browser tests passed only on the second try`);
  if (stats.skipped) problems.push(`${stats.skipped} browser tests skipped`);
  const ran = new Map();
  const walk = (suite) => { for (const spec of suite.specs ?? []) for (const t of spec.tests) if (t.results.length) ran.set(t.projectName, (ran.get(t.projectName) ?? 0) + 1); for (const child of suite.suites ?? []) walk(child); };
  for (const suite of report.suites ?? []) walk(suite);
  for (const project of projects) if (!ran.get(project)) problems.push(`project ${project} is missing in the report`);
  for (const project of ran.keys()) if (!projects.includes(project)) problems.push(`unexpected project ${project} in the report`);
  if (report.errors?.length) problems.push(`Errors outside the tests: ${report.errors.map((e) => e.message?.split("\n")[0]).join("; ")}`);
  return problems;
}

/** A part that never started leaves no trace in the results of the others, so its report itself must be there. */
export function checkParts(folder, extended) {
  return Object.keys(PARTS).flatMap((job) => Object.entries(partsOf(job, extended)).flatMap(([part, projects]) => {
    const file = path.join(folder, `reports-${job}-${part}`, "playwright", "results.json");
    return (existsSync(file) ? checkPlaywright(JSON.parse(readFileSync(file, "utf8")), projects) : ["the report is missing"]).map((problem) => `${job} ${part}: ${problem}`);
  }));
}

if (isMain(import.meta.url)) {
  const [kind, file, ...rest] = process.argv.slice(2);
  if (kind === "parts") { finish(checkParts(file), "Every part of the browser jobs is complete and passed."); process.exit(); }
  if (!existsSync(file ?? "")) { console.error(`✗ Report ${file} is missing`); process.exit(1); }
  const text = readFileSync(file, "utf8");
  const problems = kind === "junit" ? checkJunit(text, Number(rest[0] ?? 1)) : checkPlaywright(JSON.parse(text), rest);
  finish(problems, `${file}: complete and passed.`);
}
