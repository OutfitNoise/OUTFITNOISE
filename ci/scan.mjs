// Scans exactly the image archive of this run: operating system and npm packages, secrets in layers, SBOM as CycloneDX.
//   node ci/scan.mjs
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { load, IMAGE } from "./artifact.mjs";
import { split } from "./exceptions.mjs";
import { finish, isMain, tool } from "./util.mjs";

const OUT = "reports/ci/scan";
const BLOCKING = new Set(["HIGH", "CRITICAL"]);

export function judge(report) {
  const results = report?.Results ?? [];
  if (!results.some((r) => r.Class === "os-pkgs") || !results.some((r) => r.Class === "lang-pkgs")) throw new Error("The scan is incomplete: the report lacks the operating system or the npm packages");
  return results.flatMap((r) => [
    ...(r.Vulnerabilities ?? []).map((v) => ({ id: v.VulnerabilityID, component: v.PkgName, severity: v.Severity, text: `${v.Severity} ${v.VulnerabilityID} ${v.PkgName} ${v.InstalledVersion}${v.FixedVersion ? ` (fixed in ${v.FixedVersion})` : " (kein Fix)"}` })),
    ...(r.Secrets ?? []).map((s) => ({ id: s.RuleID, component: `${r.Target}:${s.StartLine}`, severity: "CRITICAL", text: `Secret ${s.RuleID} in ${r.Target}` })),
  ]);
}

if (isMain(import.meta.url)) {
  try {
    const manifest = await load();
    mkdirSync(OUT, { recursive: true });
    // The vulnerability database is cached in .data, a folder of this checkout, so that it belongs to the user of the job.
    mkdirSync(".data/trivy-cache", { recursive: true });
    const mounts = [`${path.resolve(IMAGE)}:/in:ro`, `${path.resolve(".data/trivy-cache")}:/tmp/trivy`];
    const common = ["--input", `/in/${manifest.archive.file}`, "--cache-dir", "/tmp/trivy", "--quiet"];
    const scan = tool("trivy", ["image", ...common, "--scanners", "vuln,secret", "--format", "json"], { mounts });
    if (scan.status !== 0) throw new Error(`trivy did not finish: ${scan.stderr.slice(0, 400)}`);
    const sbom = tool("trivy", ["image", ...common, "--format", "cyclonedx"], { mounts });
    if (sbom.status !== 0 || !JSON.parse(sbom.stdout).components?.length) throw new Error("The SBOM is empty");
    writeFileSync(`${OUT}/trivy.json`, scan.stdout);
    writeFileSync(`${OUT}/sbom.cdx.json`, sbom.stdout);
    const { open, accepted } = split("image", judge(JSON.parse(scan.stdout)));
    for (const f of open.filter((f) => !BLOCKING.has(f.severity))) console.log(`Note: ${f.text}`);
    for (const f of accepted) console.log(`Exception: ${f.text}`);
    const blocked = open.filter((f) => BLOCKING.has(f.severity));
    finish(blocked.map((f) => f.text), `Image ${manifest.ociManifest.slice(0, 19)} scanned: no high or critical findings. SBOM: ${OUT}/sbom.cdx.json`);
  } catch (error) {
    console.error(`✗ ${error.message}`);
    process.exitCode = 1;
  }
}
