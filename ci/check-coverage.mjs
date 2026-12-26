// Coverage gate on the merged raw data of all test jobs (reports/ci/coverage/coverage-final.json).
//   node ci/check-coverage.mjs            checks totals, critical groups and changed lines
//   node ci/check-coverage.mjs --raise    raises the frozen lower bounds to the measured values, never lowers them
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { finish, git, isMain, json, mergeBase } from "./util.mjs";

export const TARGETS = { statements: 85, branches: 80, functions: 85, lines: 85 };
export const DIFF_TARGET = 90;
/** Code where a gap costs most. Lines, in percent. */
export const GROUPS = {
  critical: { target: 95, files: ["lib/auth/**", "lib/crypto/**", "lib/env.ts", "lib/db/user-transaction.ts", "lib/db/pools.ts", "lib/server/guard.ts", "lib/server/upload.ts", "lib/ai/credentials.ts", "lib/ai/safe-fetch.ts", "lib/ai/address-policy.ts", "lib/media/store.ts", "lib/media/process.ts", "app/api/**", "app/actions/**", "proxy.ts", "scripts/migrate.mjs", "scripts/reset-password.mjs"] },
  aiAnswers: { target: 90, files: ["lib/ai/schemas.ts", "lib/ai/merge-analysis.ts", "lib/ai/provider-errors.ts", "lib/ai/generate.ts"] },
};
const BASELINE = "ci/coverage-baseline.json";
const FINAL = "reports/ci/coverage/coverage-final.json";

const glob = (pattern) => new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*\*/g, "\0").replace(/\*/g, "[^/]*").replace(/\0/g, ".*")}$`);
const relative = (file) => path.relative(process.cwd(), file).replaceAll("\\", "/");
const percent = (covered, total) => (total ? Math.floor((covered / total) * 10_000) / 100 : 100);

/** Line coverage of one file, as istanbul counts it: a line counts once, covered if one statement on it ran. */
export function lineHits(file) {
  const lines = new Map();
  for (const [id, location] of Object.entries(file.statementMap)) {
    const line = location.start.line;
    lines.set(line, (lines.get(line) ?? false) || file.s[id] > 0);
  }
  return lines;
}

export function totals(files) {
  const sum = { statements: [0, 0], branches: [0, 0], functions: [0, 0], lines: [0, 0] };
  for (const file of Object.values(files)) {
    for (const hits of Object.values(file.s)) { sum.statements[1]++; if (hits > 0) sum.statements[0]++; }
    for (const hits of Object.values(file.f)) { sum.functions[1]++; if (hits > 0) sum.functions[0]++; }
    for (const branch of Object.values(file.b)) for (const hits of branch) { sum.branches[1]++; if (hits > 0) sum.branches[0]++; }
    for (const covered of lineHits(file).values()) { sum.lines[1]++; if (covered) sum.lines[0]++; }
  }
  return Object.fromEntries(Object.entries(sum).map(([k, [c, t]]) => [k, percent(c, t)]));
}

export function groupLines(files, patterns) {
  const match = patterns.map(glob);
  let [covered, total] = [0, 0];
  for (const [name, file] of Object.entries(files)) {
    if (!match.some((m) => m.test(name))) continue;
    for (const hit of lineHits(file).values()) { total++; if (hit) covered++; }
  }
  return { percent: percent(covered, total), lines: total };
}

/** Added or changed lines per file, from a unified diff with zero context. */
export function changedLines(diff) {
  const result = new Map();
  let file = null;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) file = line === "+++ /dev/null" ? null : line.slice(6);
    const hunk = line.match(/^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/);
    if (hunk && file) {
      const [start, count] = [Number(hunk[1]), hunk[2] === undefined ? 1 : Number(hunk[2])];
      const set = result.get(file) ?? new Set();
      for (let n = start; n < start + count; n++) set.add(n);
      result.set(file, set);
    }
  }
  return result;
}

export function diffCoverage(files, changed) {
  let [covered, total] = [0, 0];
  const missed = [];
  for (const [name, lines] of changed) {
    const file = files[name];
    if (!file) continue;
    const hits = lineHits(file);
    for (const line of lines) {
      if (!hits.has(line)) continue;
      total++;
      if (hits.get(line)) covered++;
      else missed.push(`${name}:${line}`);
    }
  }
  return { covered, total, percent: percent(covered, total), missed };
}

/** Limit per metric: the target, or the frozen measurement while the code is below it. */
export function judge(measured, targets, baseline) {
  return Object.entries(targets).flatMap(([metric, target]) => {
    const limit = Math.min(target, baseline[metric] ?? target);
    return measured[metric] < limit ? [`${metric}: ${measured[metric]} % is below the limit ${limit} %${limit < target ? ` (target ${target} %)` : ""}`] : [];
  });
}

/** The frozen lower bounds may only rise: compares them with the version on the target branch. */
export function lowered(now, base, read = () => git("show", `${base}:${BASELINE}`)) {
  let before;
  try { before = JSON.parse(read()); } catch { return []; } // no frozen values on the target branch yet
  const problems = [];
  for (const kind of ["totals", "groups"]) {
    for (const [name, value] of Object.entries(before[kind] ?? {})) {
      if ((now[kind]?.[name] ?? 0) < value) problems.push(`${BASELINE}: ${name} was lowered from ${value} % to ${now[kind]?.[name] ?? 0} %`);
    }
  }
  return problems;
}

if (isMain(import.meta.url)) {
  if (!existsSync(FINAL)) { console.error(`✗ ${FINAL} is missing. Without the raw data of every test job there is no result.`); process.exit(1); }
  const files = Object.fromEntries(Object.entries(json(FINAL)).map(([name, data]) => [relative(name), data]));
  const measured = totals(files);
  const groups = Object.fromEntries(Object.entries(GROUPS).map(([name, g]) => [name, groupLines(files, g.files)]));
  const baseline = existsSync(BASELINE) ? json(BASELINE) : { totals: {}, groups: {} };
  if (process.argv.includes("--raise")) {
    const up = (old, now) => Math.max(old ?? 0, now);
    const next = {
      note: "Measured lower bounds while the code is below the targets of docs/development/ci-specification.md. Only ever raised (node ci/check-coverage.mjs --raise), never lowered.",
      totals: Object.fromEntries(Object.entries(measured).map(([k, v]) => [k, up(baseline.totals[k], Math.floor(v))])),
      groups: Object.fromEntries(Object.entries(groups).map(([k, v]) => [k, up(baseline.groups[k], Math.floor(v.percent))])),
    };
    writeFileSync(BASELINE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`${BASELINE} updated.`);
  } else {
    const problems = [...judge(measured, TARGETS, baseline.totals)];
    for (const [name, group] of Object.entries(GROUPS)) {
      if (!groups[name].lines) problems.push(`${name}: no file of the group is in the report`);
      problems.push(...judge({ [name]: groups[name].percent }, { [name]: group.target }, baseline.groups));
    }
    const base = mergeBase();
    problems.push(...lowered(baseline, base));
    const scope = ["lib", "i18n", "app/api", "app/actions", "themes", "proxy.ts", "scripts"]; // the same files as COVERED in vitest.config.ts
    const changed = changedLines(git("diff", "-U0", "--no-color", "--diff-filter=AM", base, "--", ...scope));
    // A local run also counts new files that are not committed yet, so that it gives the same answer as the pull request.
    for (const name of git("ls-files", "--others", "--exclude-standard", "--", ...scope).split("\n").filter(Boolean)) {
      changed.set(name, new Set(readFileSync(name, "utf8").split("\n").map((_, i) => i + 1)));
    }
    const delta = diffCoverage(files, changed);
    if (delta.total && delta.percent < DIFF_TARGET) problems.push(`Changed lines: ${delta.percent} % covered, required are ${DIFF_TARGET} %. Without a test: ${delta.missed.slice(0, 30).join(", ")}${delta.missed.length > 30 ? " …" : ""}`);
    const row = (name, value, target) => `| ${name} | ${value} % | ${target} % | ${value >= target ? "reached" : "missed"} |`;
    const report = ["| Measurement | Value | Target | Status |", "|---|---|---|---|",
      ...Object.entries(TARGETS).map(([k, t]) => row(k, measured[k], t)), ...Object.entries(GROUPS).map(([k, g]) => row(k, groups[k].percent, g.target)),
      delta.total ? row(`changed lines (${delta.total})`, delta.percent, DIFF_TARGET) : `| changed lines | – | ${DIFF_TARGET} % | no executable line changed, totals checked |`].join("\n");
    console.log(report);
    writeFileSync("reports/ci/coverage/summary.md", `${report}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `## Coverage against ${base.slice(0, 7)}\n\n${report}\n`, { flag: "a" });
    finish(problems, "Coverage limits are met.");
  }
}
