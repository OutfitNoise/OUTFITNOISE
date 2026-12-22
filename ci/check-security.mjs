// Secrets, known vulnerabilities, licences and static analysis. A tool that fails to run fails the check.
//   node ci/check-security.mjs [secrets|dependencies|licences|sast]...
import { execSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { split } from "./exceptions.mjs";
import { finish, git, isMain, mergeBase, tool } from "./util.mjs";

const REPORTS = "reports/ci/security";
/** Licences that allow use in a self-hosted app without further duties than the notice. */
export const ALLOWED_LICENCES = new Set([
  "MIT", "MIT-0", "ISC", "0BSD", "BSD-2-Clause", "BSD-3-Clause", "Apache-2.0", "BlueOak-1.0.0", "CC0-1.0", "CC-BY-4.0", "Python-2.0", "MPL-2.0",
  "(MIT OR CC0-1.0)", "(AFL-2.1 OR BSD-3-Clause)", "Apache-2.0 AND LGPL-3.0-or-later",
]);
/**
 * Licences that are fine for named packages only. libvips is a separate shared library that sharp loads, unchanged. Linux and macOS get
 * it as its own package, on Windows it is inside @img/sharp-win32-x64 ("Apache-2.0 AND LGPL-3.0-or-later" above).
 */
const ALLOWED_FOR = { "LGPL-3.0-or-later": /^@img\/sharp-libvips-[a-z0-9-]+$/ };
const SEVERITIES = ["low", "moderate", "high", "critical"];
const BLOCKING = new Set(["high", "critical"]);

export function judgeAdvisories(advisories) {
  const findings = advisories.map((a) => ({ id: a.github_advisory_id ?? String(a.id), component: a.module_name, severity: a.severity, text: `${a.severity} ${a.module_name} ${a.vulnerable_versions}: ${a.title}` }));
  const unknown = findings.filter((f) => !SEVERITIES.includes(f.severity));
  if (unknown.length) throw new Error(`Unbekannte Schwere bei ${unknown.map((f) => f.id).join(", ")}`);
  return findings;
}

export function judgeLicences(byLicence) {
  return Object.entries(byLicence).filter(([licence]) => !ALLOWED_LICENCES.has(licence)).flatMap(([licence, packages]) => packages.filter((p) => !ALLOWED_FOR[licence]?.test(p.name)).map((p) => ({ id: licence, component: p.name, text: `${p.name}: Lizenz ${licence} ist nicht freigegeben` })));
}

const checks = {
  secrets() {
    // Commits of this change and the files as they are now. Findings show no value, only file, line and rule.
    const base = mergeBase();
    const head = git("rev-parse", "HEAD");
    const range = base === head ? [] : ["git", "--log-opts", `${base}..${head}`, "--config", "/repo/.gitleaks.toml"];
    const findings = [];
    for (const args of [range, ["dir", "--max-target-megabytes", "5", "--config", "/repo/.gitleaks.toml"]].filter((a) => a.length)) {
      const run = tool("gitleaks", [...args, "/repo", "--redact", "--no-banner", "--exit-code", "0", "--report-format", "json", "--report-path", "-", "--log-level", "error"]);
      if (run.status !== 0) throw new Error(`gitleaks ${args[0]} lief nicht durch: ${run.stderr.slice(0, 400)}`);
      for (const f of JSON.parse(run.stdout || "[]")) {
        const file = f.File.replace(/^\/repo\//, "");
        if (/^(node_modules|\.next|\.data|reports|test-results|dist)\//.test(file) || file === ".env.local") continue;
        findings.push({ id: f.RuleID, component: `${file}:${f.StartLine}`, text: `${file}:${f.StartLine} ${f.RuleID}${f.Commit ? ` in ${f.Commit.slice(0, 7)}` : ""}` });
      }
    }
    return { findings, blocking: () => true, what: base === head ? "Dateien" : `Dateien und Commits ${base.slice(0, 7)}..${head.slice(0, 7)}` };
  },
  dependencies() {
    let raw;
    try { raw = execSync("pnpm audit --json", { encoding: "utf8", maxBuffer: 1 << 26 }); } catch (error) { raw = error.stdout; }
    const report = JSON.parse(raw || "null");
    if (!report?.metadata?.vulnerabilities) throw new Error("pnpm audit lieferte keinen Bericht");
    const findings = judgeAdvisories(Object.values(report.advisories ?? {}));
    return { findings, blocking: (f) => BLOCKING.has(f.severity), what: `${report.metadata.dependencies ?? "alle"} Pakete` };
  },
  licences() {
    const report = JSON.parse(execSync("pnpm licenses list --json", { encoding: "utf8", maxBuffer: 1 << 26 }));
    return { findings: judgeLicences(report), blocking: () => true, what: `${Object.values(report).flat().length} Pakete` };
  },
  sast() {
    // Rules come from the Semgrep registry: JavaScript, TypeScript, React, Node.js, Docker, GitHub Actions and OWASP Top 10.
    const configs = ["p/typescript", "p/javascript", "p/react", "p/nodejs", "p/security-audit", "p/dockerfile", "p/github-actions", "p/owasp-top-ten"].flatMap((c) => ["--config", c]);
    const run = tool("semgrep", ["semgrep", "scan", "--metrics=off", "--disable-version-check", "--json", "--quiet", ...configs, "--exclude", "prototypes", "--exclude", "docs", "."], { mounts: [] });
    const report = JSON.parse(run.stdout || "null");
    if (!report || run.status > 1) throw new Error(`semgrep lief nicht durch: ${run.stderr.slice(0, 400)}`);
    if (report.errors.length) throw new Error(`semgrep konnte ${report.errors.length} Dateien nicht lesen: ${report.errors.slice(0, 3).map((e) => e.path).join(", ")}`);
    const findings = report.results.map((r) => ({ id: r.check_id, component: `${r.path}:${r.start.line}`, text: `${r.path}:${r.start.line} ${r.extra.severity} ${r.check_id}` }));
    return { findings, blocking: () => true, what: `${report.paths.scanned.length} Dateien` };
  },
};

if (isMain(import.meta.url)) {
  const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(checks);
  mkdirSync(REPORTS, { recursive: true });
  const problems = [];
  for (const name of wanted) {
    try {
      const { findings, blocking, what } = checks[name]();
      const { open, accepted } = split(name, findings);
      writeFileSync(`${REPORTS}/${name}.json`, JSON.stringify({ open, accepted }, null, 2));
      const blocked = open.filter(blocking);
      for (const f of open.filter((f) => !blocking(f))) console.log(`Hinweis ${name}: ${f.text}`);
      for (const f of accepted) console.log(`Ausnahme ${name}: ${f.text}`);
      problems.push(...blocked.map((f) => `${name}: ${f.text}`));
      console.log(`${name}: ${what} geprüft, ${blocked.length} blockierend, ${open.length - blocked.length} Hinweise, ${accepted.length} Ausnahmen.`);
    } catch (error) {
      problems.push(`${name}: Prüfung unvollständig. ${error.message}`);
    }
  }
  finish(problems, "Sicherheitsprüfung bestanden.");
}
