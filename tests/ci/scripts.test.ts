// The checks of the pipeline find what they promise to find. Each case puts one fault into a small, isolated input.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript module without types
import { checkMigrations, checkTest, checkText, checkTitle, checksum } from "@/ci/check-repo.mjs";
// @ts-expect-error plain JavaScript module without types
import { checkExceptions, split } from "@/ci/exceptions.mjs";
// @ts-expect-error plain JavaScript module without types
import { changedLines, diffCoverage, judge, totals } from "@/ci/check-coverage.mjs";
// @ts-expect-error plain JavaScript module without types
import { checkJunit, checkPlaywright } from "@/ci/check-report.mjs";
// @ts-expect-error plain JavaScript module without types
import { checkBrand, checkClientBorder, checkDesign, checkLanguages } from "@/ci/check-code.mjs";
// @ts-expect-error plain JavaScript module without types
import { judgeAdvisories, judgeLicences } from "@/ci/check-security.mjs";
// @ts-expect-error plain JavaScript module without types
import { judge as judgeScan } from "@/ci/scan.mjs";
// @ts-expect-error plain JavaScript module without types
import { checkArtifact, isMissing, movesLatest, pickRun, releaseNotes, releaseTags, resolveTag } from "@/ci/release.mjs";

const NOW = new Date("2026-12-22T12:00:00Z");
const exception = { tool: "dependencies", id: "GHSA-aaaa-bbbb-cccc", component: "left-pad", reason: "Only reachable in a development script, fix announced", owner: "panic-Patrick", ticket: "https://github.com/x/y/issues/1", expires: "2027-01-31" };

describe("repository check", () => {
  it("finds conflict markers, CR line ends, trailing spaces, a missing last newline and broken YAML keys", () => {
    expect(checkText("a.ts", "<<<<<<< HEAD\nx\n")).toContain("a.ts: Konfliktmarker");
    expect(checkText("a.ts", "x\r\n")).toContain("a.ts: Zeilenenden mit CR");
    expect(checkText("a.ts", "x \n")).toContain("a.ts:1: Leerzeichen am Zeilenende");
    expect(checkText("a.ts", "x")).toContain("a.ts: Zeilenumbruch am Dateiende fehlt");
    expect(checkText("a.yml", "a: 1\na: 2\n").join()).toMatch(/DUPLICATE_KEY/);
    expect(checkText("a.json", "{\n")).toContain("a.json: kein gültiges JSON");
    expect(checkText("a.ts", "fine\n")).toEqual([]);
  });

  it("finds switched-off tests and fixed waiting times", () => {
    expect(checkTest("t.ts", 'test.only("x", () => {});\n')).toHaveLength(1);
    expect(checkTest("t.ts", 'it.skip("x", () => {});\n')).toHaveLength(1);
    expect(checkTest("t.ts", "describe.fixme('x')\n")).toHaveLength(1);
    expect(checkTest("t.ts", "await page.waitForTimeout(300);\n")).toHaveLength(1);
    expect(checkTest("t.ts", 'it.skipIf(isWindows)("x (nur Linux und macOS)", () => {});\n')).toEqual([]);
  });

  it("finds a changed, removed, unlisted or late published migration", () => {
    const files = { "0001_a.sql": "A;\n", "0002_b.sql": "B;\n" };
    const locked = { "0001_a.sql": checksum("A;\n"), "0002_b.sql": checksum("B;\n") };
    expect(checkMigrations(files, locked, locked)).toEqual([]);
    expect(checkMigrations({ ...files, "0001_a.sql": "A2;\n" }, locked, locked)).toContain("db/migrations/0001_a.sql: veröffentlichte Migration wurde geändert");
    expect(checkMigrations({ "0002_b.sql": "B;\n" }, locked, locked).join()).toMatch(/0001_a.sql: veröffentlichte Migration fehlt/);
    expect(checkMigrations({ ...files, "0003_c.sql": "C;\n" }, locked, locked).join()).toMatch(/0003_c.sql fehlt/);
    expect(checkMigrations({ ...files, "0001_z.sql": "Z;\n" }, { ...locked, "0001_z.sql": checksum("Z;\n") }, locked).join()).toMatch(/steht vor einer veröffentlichten/);
    // Same content with Windows line ends is the same migration, as scripts/migrate.mjs counts it.
    expect(checkMigrations({ ...files, "0001_a.sql": "A;\r\n" }, locked, locked)).toEqual([]);
  });

  it("wants Conventional Commits as pull request title", () => {
    expect(checkTitle("fix(closet): Foto bleibt nach dem Löschen")).toEqual([]);
    expect(checkTitle("feat!: neue Datenbank")).toEqual([]);
    expect(checkTitle("Update stuff")).toHaveLength(1);
    expect(checkTitle("fix:missing space")).toHaveLength(1);
  });
});

describe("exceptions", () => {
  it("accept one narrow, current entry and only for its finding", () => {
    expect(checkExceptions([exception], NOW)).toEqual([]);
    const { open, accepted } = split("dependencies", [{ id: exception.id, component: "left-pad" }, { id: exception.id, component: "other" }], [exception]);
    expect(accepted).toHaveLength(1);
    expect(open).toEqual([{ id: exception.id, component: "other" }]);
  });
  it("block expired, vague, incomplete or endless entries", () => {
    expect(checkExceptions([{ ...exception, expires: "2026-12-01" }], NOW).join()).toMatch(/abgelaufen/);
    expect(checkExceptions([{ ...exception, id: "*" }], NOW).join()).toMatch(/genau eine Regel/);
    expect(checkExceptions([{ ...exception, id: "high" }], NOW).join()).toMatch(/genau eine Regel/);
    expect(checkExceptions([{ ...exception, owner: "" }], NOW).join()).toMatch(/owner fehlt/);
    expect(checkExceptions([{ ...exception, expires: "2029-01-01" }], NOW).join()).toMatch(/mehr als ein Jahr/);
    expect(() => split("dependencies", [], [{ ...exception, expires: "2020-01-01" }])).toThrow(/abgelaufen/);
  });
});

describe("dependency, licence and image findings", () => {
  it("rates advisories by their severity and refuses an unknown one", () => {
    const [f] = judgeAdvisories([{ github_advisory_id: "GHSA-1", module_name: "x", severity: "high", vulnerable_versions: "<2", title: "t" }]);
    expect(f).toMatchObject({ id: "GHSA-1", component: "x", severity: "high" });
    expect(() => judgeAdvisories([{ id: 1, module_name: "x", severity: "urgent" }])).toThrow(/Unbekannte Schwere/);
  });
  it("names every package under a licence that is not on the list", () => {
    expect(judgeLicences({ MIT: [{ name: "a" }], "GPL-3.0": [{ name: "b" }] })).toEqual([expect.objectContaining({ id: "GPL-3.0", component: "b" })]);
  });
  it("accepts the LGPL only for the libvips packages of sharp", () => {
    const names = ["@img/sharp-libvips-linux-x64", "@img/sharp-libvips-linuxmusl-x64", "other", "x@img/sharp-libvips-linux-x64"];
    expect(judgeLicences({ "LGPL-3.0-or-later": names.map((name) => ({ name })) }).map((f: { component: string }) => f.component)).toEqual(["other", "x@img/sharp-libvips-linux-x64"]);
  });
  it("calls an image scan without OS or npm packages incomplete", () => {
    expect(() => judgeScan({ Results: [{ Class: "lang-pkgs" }] })).toThrow(/unvollständig/);
    expect(judgeScan({ Results: [{ Class: "os-pkgs", Vulnerabilities: [{ VulnerabilityID: "CVE-1", PkgName: "busybox", Severity: "HIGH", InstalledVersion: "1" }] }, { Class: "lang-pkgs" }] })).toEqual([expect.objectContaining({ id: "CVE-1", severity: "HIGH" })]);
  });
});

describe("coverage gate", () => {
  const file = { statementMap: { 0: { start: { line: 1 } }, 1: { start: { line: 2 } }, 2: { start: { line: 2 } }, 3: { start: { line: 3 } } }, s: { 0: 1, 1: 0, 2: 1, 3: 0 }, f: { 0: 1, 1: 0 }, b: { 0: [1, 0] } };
  it("counts lines like istanbul and does not add percentages", () => {
    expect(totals({ "a.ts": file })).toEqual({ statements: 50, branches: 50, functions: 50, lines: 66.66 });
  });
  it("keeps the target, or the frozen measurement while below it, and never rounds up", () => {
    expect(judge({ lines: 84.99 }, { lines: 85 }, {})).toHaveLength(1);
    expect(judge({ lines: 72 }, { lines: 85 }, { lines: 72 })).toEqual([]);
    expect(judge({ lines: 71.99 }, { lines: 85 }, { lines: 72 })[0]).toMatch(/Ziel 85/);
  });
  it("measures changed lines only where there is code", () => {
    const changed = changedLines("diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ -0,0 +2,2 @@\n+x\n+y\n");
    expect([...changed.get("a.ts")!]).toEqual([2, 3]);
    expect(diffCoverage({ "a.ts": file }, changed)).toMatchObject({ covered: 1, total: 2, percent: 50, missed: ["a.ts:3"] });
    expect(diffCoverage({ "a.ts": file }, changedLines("+++ b/a.ts\n@@ -1 +9 @@\n"))).toMatchObject({ total: 0 });
  });
});

describe("test reports", () => {
  it("refuses empty, failed, too small or skipped JUnit reports", () => {
    const ok = '<testsuites tests="3" failures="0" errors="0"><testcase name="a"></testcase></testsuites>';
    expect(checkJunit(ok, 1)).toEqual([]);
    expect(checkJunit("", 1)).toHaveLength(1);
    expect(checkJunit(ok, 5).join()).toMatch(/mindestens 5/);
    expect(checkJunit(ok.replace('failures="0"', 'failures="1"'), 1).join()).toMatch(/fehlgeschlagen/);
    expect(checkJunit('<testsuites tests="1" failures="0" errors="0"><testcase name="a"><skipped/></testcase></testsuites>', 1, "linux").join()).toMatch(/übersprungen/);
    expect(checkJunit('<testsuites tests="1" failures="0" errors="0"><testcase name="b (nur Linux und macOS)"><skipped/></testcase></testsuites>', 1, "win32")).toEqual([]);
  });
  it("refuses a Playwright report with a flaky test, a missing or unknown project", () => {
    const suite = (project: string) => ({ specs: [{ tests: [{ projectName: project, results: [{}] }] }] });
    const report = { stats: { expected: 2, unexpected: 0, flaky: 0, skipped: 0 }, suites: [suite("a"), suite("b")], errors: [] };
    expect(checkPlaywright(report, ["a", "b"])).toEqual([]);
    expect(checkPlaywright({ ...report, stats: { ...report.stats, flaky: 1 } }, ["a", "b"]).join()).toMatch(/zweiten Versuch/);
    expect(checkPlaywright(report, ["a", "b", "c"]).join()).toMatch(/Projekt c fehlt/);
    expect(checkPlaywright(report, ["a"]).join()).toMatch(/Unerwartetes Projekt b/);
    expect(checkPlaywright({}, ["a"])).toHaveLength(1);
  });
});

describe("code rules", () => {
  it("keeps server modules, Node APIs and private settings out of client code", () => {
    const server = () => 'import "server-only";\n';
    expect(checkClientBorder("c.tsx", '"use client";\nimport { env } from "@/lib/env";\n', server).join()).toMatch(/Servermodul @\/lib\/env/);
    expect(checkClientBorder("c.tsx", '"use client";\nimport type { X } from "@/lib/env";\n', server)).toEqual([]);
    expect(checkClientBorder("c.tsx", '"use client";\nimport fs from "node:fs";\n').join()).toMatch(/node:fs/);
    expect(checkClientBorder("c.tsx", '"use client";\nconst k = process.env.DB_PASSWORD;\n').join()).toMatch(/DB_PASSWORD/);
    expect(checkClientBorder("s.tsx", 'import { env } from "@/lib/env";\n', server)).toEqual([]);
  });
  it("finds colours outside the design tokens and a logo outside BrandLogo", () => {
    expect(checkDesign("components/a.tsx", '<p className="text-red-500">')).toHaveLength(1);
    expect(checkDesign("components/a.tsx", '<p className="bg-[#ff0000]">')).toHaveLength(1);
    expect(checkDesign("components/a.tsx", 'const c = "#ff3b30";')).toHaveLength(1);
    expect(checkDesign("components/a.tsx", '<img src="/OUTFITNOISE.svg" />').join()).toMatch(/BrandLogo/);
    expect(checkDesign("components/a.tsx", '<p className="text-primary bg-surface">')).toEqual([]);
  });
  it("finds a second logo file and a missing brand font", () => {
    const files = (name: string) => (name === "app/globals.css" ? "mask: url(../OUTFITNOISE.svg)" : 'const exo = Exo_2({ weight: "900", style: "italic" });\n<html lang="de">');
    expect(checkBrand(["OUTFITNOISE.svg"], files)).toEqual([]);
    expect(checkBrand(["OUTFITNOISE.svg", "public/logo.svg"], files).join()).toMatch(/Logo-Dateien/);
    expect(checkBrand(["OUTFITNOISE.svg"], (n: string) => (n === "app/globals.css" ? files(n) : '<html lang="de">')).join()).toMatch(/Exo 2/);
  });
  it("compares language files once there are some", () => {
    const read = (name: string) => (name.endsWith("de.json") ? '{"a":{"b":"Hallo"},"c":"x"}' : '{"a":{"b":""}}');
    const result = checkLanguages(["messages/de.json", "messages/en.json"], read);
    expect(result.problems).toEqual(["messages/en.json: a.b ist leer", "messages/en.json: c fehlt"]);
    expect(checkLanguages(["app/page.tsx"]).languageFiles).toBe(0);
  });
});

describe("frozen coverage values", () => {
  // @ts-expect-error plain JavaScript module without types
  const load = () => import("@/ci/check-coverage.mjs");
  it("may rise but not fall against the target branch", async () => {
    const { lowered } = await load();
    const before = () => JSON.stringify({ totals: { lines: 74 }, groups: { critical: 71 } });
    expect(lowered({ totals: { lines: 75 }, groups: { critical: 71 } }, "base", before)).toEqual([]);
    expect(lowered({ totals: { lines: 73 }, groups: { critical: 71 } }, "base", before).join()).toMatch(/lines wurde von 74 % auf 73 % gesenkt/);
    expect(lowered({ totals: { lines: 74 }, groups: {} }, "base", before).join()).toMatch(/critical/);
    expect(lowered({ totals: {} }, "base", () => { throw new Error("missing"); })).toEqual([]);
  });
});

describe("release version", () => {
  const SHA = "a".repeat(40);
  const repo = (tags: Record<string, string>, onMaster = true) => (...args: string[]) => {
    if (args[0] === "rev-parse") { const sha = tags[args[2].replace(/^refs\/tags\/|\^\{commit\}$/g, "")]; if (!sha) throw new Error("unknown"); return sha; }
    if (!onMaster) throw new Error("not an ancestor");
    return "";
  };
  const run = { id: 7, path: ".github/workflows/release.yml", head_branch: "v1.2.3", head_sha: SHA, status: "completed", conclusion: "success", event: "push" };

  it("takes only an existing tag on master", () => {
    expect(resolveTag("1.2.3", repo({ "v1.2.3": SHA }))).toEqual({ version: "1.2.3", sha: SHA, stable: true });
    expect(resolveTag("1.2.3-rc.1", repo({ "v1.2.3-rc.1": SHA })).stable).toBe(false);
    expect(() => resolveTag("1.2.4", repo({ "v1.2.3": SHA }))).toThrow(/gibt es nicht/);
    expect(() => resolveTag("1.2.3", repo({ "v1.2.3": SHA }, false))).toThrow(/nicht zur Historie/);
    for (const bad of ["", "1.2", "latest", "1.2.3; id", "--help", "1.2.3\nstable=true"]) expect(() => resolveTag(bad, repo({})), bad).toThrow(/keine Version/);
  });

  it("publishes only from a green release run of the same tag and commit", () => {
    const wanted = { version: "1.2.3", sha: SHA };
    expect(pickRun([run, { ...run, id: 9 }, { ...run, id: 11, conclusion: "failure" }], wanted)).toBe(9);
    for (const change of [{ conclusion: "failure" }, { conclusion: "cancelled" }, { status: "in_progress", conclusion: null }, { head_sha: "b".repeat(40) }, { head_branch: "master" },
      { head_branch: "v1.2.4" }, { path: ".github/workflows/ci.yml" }, { event: "pull_request" }]) {
      expect(() => pickRun([{ ...run, ...change }], wanted), JSON.stringify(change)).toThrow(/keinen vollständig grünen Lauf/);
    }
    expect(() => pickRun([], wanted)).toThrow(/nichts veröffentlicht/);
  });

  it("takes only a clear answer of the registry as missing", () => {
    expect(isMissing("GET https://ghcr.io/v2/x/manifests/1.2.3: MANIFEST_UNKNOWN: manifest unknown")).toBe(true);
    for (const error of ["dial tcp: i/o timeout", "UNAUTHORIZED: authentication required", "DENIED: denied", "unexpected status code 503", ""]) expect(isMissing(error), error).toBe(false);
  });

  it("moves latest only forward", () => {
    for (const [version, current] of [["1.2.10", "1.2.9"], ["2.0.0", "1.9.9"], ["1.0.0", null], ["1.0.0", "master"]]) expect(movesLatest(version, current), `${current} to ${version}`).toBe(true);
    for (const [version, current] of [["1.2.9", "1.2.10"], ["1.2.3", "1.2.3"], ["1.9.9", "2.0.0"]]) expect(movesLatest(version, current), `${current} to ${version}`).toBe(false);
  });

  it("lets a pre-release and the stable version of one commit exist side by side", () => {
    const sha = "3c7c44e0e0ca467dec31acd66575374a3141aa76";
    expect(releaseTags("1.2.3", sha)).toEqual(["1.2.3", "sha-3c7c44e0e0ca"]);
    expect(releaseTags("1.2.3-rc.1", sha)).toEqual(["1.2.3-rc.1", "sha-3c7c44e0e0ca-rc.1"]);
  });

  it("lists the changes since the last stable version, or all of them for the first release", () => {
    const asked: string[][] = [];
    const run = (previous: string | null) => (...args: string[]) => {
      asked.push(args);
      if (args[0] !== "describe") return "- Fix a fault (abc1234)";
      if (!previous) throw new Error("no tag");
      return previous;
    };
    const notes = releaseNotes("1.2.4", "ghcr.io/x/y@sha256:1", run("v1.2.3"));
    expect(notes).toContain("ghcr.io/x/y@sha256:1");
    expect(notes).toContain("Änderungen seit v1.2.3\n\n- Fix a fault (abc1234)");
    expect(asked[1].at(-1)).toBe("v1.2.3..v1.2.4");
    expect(releaseNotes("1.0.0", "r", run(null))).toContain("## Änderungen\n");
    expect(asked[3].at(-1)).toBe("v1.0.0");
  });

  it("says so when the tested image is gone", () => {
    expect(() => checkArtifact([{ name: "image-artifact", expired: false }])).not.toThrow();
    expect(() => checkArtifact([{ name: "image-artifact", expired: true }])).toThrow(/abgelaufen/);
    expect(() => checkArtifact([{ name: "app-artifact", expired: false }])).toThrow(/abgelaufen/);
  });
});
