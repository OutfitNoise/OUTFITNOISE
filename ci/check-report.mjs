// A test job only counts with a complete, valid report: at least one test, no failure, no skip, no flaky test, every expected project.
//   node ci/check-report.mjs junit <file> <min tests>
//   node ci/check-report.mjs playwright <results.json> <project> [<project> …]
import { existsSync, readFileSync } from "node:fs";
import { finish, isMain } from "./util.mjs";

/** Skips that only exist on Windows, because the test needs a Unix file system. Everything else must run. */
const PLATFORM_SKIP = /\(nur Linux und macOS\)/;

export function checkJunit(xml, min, platform = process.platform) {
  const root = xml.match(/<testsuites\b[^>]*>/)?.[0];
  if (!root) return ["Der JUnit-Bericht ist leer oder ungültig"];
  const count = (name) => Number(root.match(new RegExp(`\\b${name}="(\\d+)"`))?.[1] ?? NaN);
  const [tests, failures, errors] = [count("tests"), count("failures"), count("errors")];
  const skipped = [...xml.matchAll(/<testcase\b[^>]*name="([^"]*)"[^>]*>\s*<skipped/g)].map((m) => m[1]).filter((name) => !(platform === "win32" && PLATFORM_SKIP.test(name)));
  const problems = [];
  if (!Number.isFinite(tests) || tests < min) problems.push(`${Number.isFinite(tests) ? tests : "keine"} Tests im Bericht, erwartet sind mindestens ${min}`);
  if (failures || errors) problems.push(`${failures + errors} Tests fehlgeschlagen`);
  if (skipped.length) problems.push(`${skipped.length} Tests übersprungen: ${skipped.slice(0, 5).join("; ")}`);
  return problems;
}

export function checkPlaywright(report, projects) {
  const problems = [];
  const { stats } = report;
  if (!stats) return ["Der Playwright-Bericht ist leer oder ungültig"];
  if (stats.unexpected) problems.push(`${stats.unexpected} Browsertests fehlgeschlagen`);
  if (stats.flaky) problems.push(`${stats.flaky} Browsertests erst beim zweiten Versuch bestanden`);
  if (stats.skipped) problems.push(`${stats.skipped} Browsertests übersprungen`);
  const ran = new Map();
  const walk = (suite) => { for (const spec of suite.specs ?? []) for (const t of spec.tests) if (t.results.length) ran.set(t.projectName, (ran.get(t.projectName) ?? 0) + 1); for (const child of suite.suites ?? []) walk(child); };
  for (const suite of report.suites ?? []) walk(suite);
  for (const project of projects) if (!ran.get(project)) problems.push(`Projekt ${project} fehlt im Bericht`);
  for (const project of ran.keys()) if (!projects.includes(project)) problems.push(`Unerwartetes Projekt ${project} im Bericht`);
  if (report.errors?.length) problems.push(`Fehler außerhalb der Tests: ${report.errors.map((e) => e.message?.split("\n")[0]).join("; ")}`);
  return problems;
}

if (isMain(import.meta.url)) {
  const [kind, file, ...rest] = process.argv.slice(2);
  if (!existsSync(file ?? "")) { console.error(`✗ Bericht ${file} fehlt`); process.exit(1); }
  const text = readFileSync(file, "utf8");
  const problems = kind === "junit" ? checkJunit(text, Number(rest[0] ?? 1)) : checkPlaywright(JSON.parse(text), rest);
  finish(problems, `${file}: vollständig und bestanden.`);
}
