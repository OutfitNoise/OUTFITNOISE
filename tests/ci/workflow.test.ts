// Contract of the pipeline itself: graph, triggers, rights, pinned actions, and the decision of the merge gate on synthetic results.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { JOBS as LOCAL } from "@/ci/run.mjs";
import { EXTENDED, JOBS as BROWSER, PARTS, partsOf } from "@/ci/browser.mjs";

type Job = { name?: string; needs?: string[] | string; if?: string; permissions?: unknown; "timeout-minutes"?: number | string; steps?: Step[]; uses?: string; environment?: unknown; "continue-on-error"?: unknown; strategy?: { "fail-fast"?: boolean; matrix: { part: string | string[] } } };
type Step = { uses?: string; run?: string; with?: Record<string, unknown>; env?: Record<string, string>; if?: string; "continue-on-error"?: unknown };
const read = (name: string) => parse(readFileSync(`.github/workflows/${name}`, "utf8"));
const ci = read("ci.yml");
const jobs: Record<string, Job> = ci.jobs;
const needs = (id: string) => [jobs[id].needs ?? []].flat();

const GRAPH: Record<string, string[]> = {
  validate: [], quality: ["validate"], security: ["validate"], unit: ["quality", "security"], database: ["quality", "security"], integration: ["quality", "security"],
  coverage: ["unit", "database", "integration"], build: ["unit", "database", "integration", "coverage"], e2e: ["build"], visual: ["build"], a11y: ["build"], performance: ["build"],
  image: ["e2e", "visual", "a11y", "performance"], smoke: ["image"], scan: ["image"],
};
const REQUIRED = Object.keys(GRAPH);
const ancestors = (id: string): Set<string> => new Set(needs(id).flatMap((n) => [n, ...ancestors(n)]));

describe("graph of ci.yml", () => {
  it("has exactly the 15 jobs of docs/development/ci-specification.md and the gate, with the direct predecessors of the table", () => {
    expect(Object.keys(jobs).sort()).toEqual([...REQUIRED, "merge_gate"].sort());
    for (const [id, predecessors] of Object.entries(GRAPH)) expect(needs(id).sort(), id).toEqual([...predecessors].sort());
  });

  it("lets the gate wait for every required job, and its own list matches", () => {
    expect(needs("merge_gate").sort()).toEqual([...REQUIRED].sort());
    expect(jobs.merge_gate.name).toBe("OUTFITNOISE Merge Gate");
    expect(jobs.merge_gate.if).toBe("${{ always() }}");
    expect(jobs.merge_gate.permissions).toEqual({});
    expect(jobs.merge_gate.steps!.some((s) => s.uses)).toBe(false);
    const list = jobs.merge_gate.steps![0].run!.match(/const expected = '([^']+)'/)![1].split(" ");
    expect(list.sort()).toEqual([...REQUIRED].sort());
  });

  it("builds only after every test that needs no build, and the image only after every browser job", () => {
    for (const before of ["validate", "quality", "security", "unit", "database", "integration", "coverage"]) expect(ancestors("build").has(before), before).toBe(true);
    for (const before of ["e2e", "visual", "a11y", "performance", "build"]) expect(ancestors("image").has(before), before).toBe(true);
    for (const after of ["smoke", "scan"]) expect(ancestors(after).has("image")).toBe(true);
  });

  it("uses plain success conditions in every job and step, and no silent exceptions", () => {
    const text = readFileSync(".github/workflows/ci.yml", "utf8");
    expect(text).not.toMatch(/continue-on-error|\|\| true|--passWithNoTests|--update-snapshots|-u\b/);
    for (const id of REQUIRED) {
      expect(jobs[id].if, id).toBeUndefined();
      for (const step of jobs[id].steps!) if (step.if) expect(["success()", "failure()"], `${id}: ${step.if}`).toContain(step.if);
    }
  });

  it("runs the same command as locally in every job", () => {
    for (const id of REQUIRED) {
      expect(jobs[id].steps!.map((s) => s.run).filter(Boolean)).toContain(`node ci/run.mjs ${id}${id in PARTS ? ' "$PART"' : ""}`);
      expect(LOCAL[id as keyof typeof LOCAL], id).toBeTruthy();
    }
    expect(Object.keys(LOCAL)).toEqual(REQUIRED);
  });

  it("has timeouts of the agreed size", () => {
    for (const id of ["validate", "quality", "security"]) expect(jobs[id]["timeout-minutes"], id).toBe(10);
    for (const id of ["unit", "database", "integration", "coverage", "build"]) expect(jobs[id]["timeout-minutes"], id).toBe(20);
    for (const id of ["e2e", "visual", "a11y", "performance", "image", "smoke", "scan"]) expect(jobs[id]["timeout-minutes"], id).toBe(30);
  });

  it("starts for pull requests, pushes, merge groups and by hand, without path filters", () => {
    expect(ci.on.pull_request.types).toEqual(expect.arrayContaining(["opened", "synchronize", "reopened", "ready_for_review", "edited"]));
    expect(ci.on.push.branches).toEqual(["main"]);
    expect(ci.on.merge_group.types).toEqual(["checks_requested"]);
    expect(ci.on).toHaveProperty("workflow_dispatch");
    expect(JSON.stringify(ci.on)).not.toMatch(/paths/);
    expect(ci.concurrency["cancel-in-progress"]).toBe("${{ github.event_name == 'pull_request' }}");
  });

  it("checks every browser project of the job against its report", () => {
    for (const job of ["e2e", "visual", "a11y", "performance"]) expect(LOCAL[job as keyof typeof LOCAL]).toEqual([`node ci/browser.mjs ${job}`]);
    expect(Object.keys(BROWSER).sort()).toEqual(["a11y", "e2e", "performance", "visual"]);
  });

  it("runs every project of a split job in exactly one part, in the normal and in the extended run", () => {
    for (const extended of [false, true]) {
      for (const job of Object.keys(PARTS) as (keyof typeof PARTS)[]) {
        const all = [...BROWSER[job], ...(job === "e2e" && extended ? EXTENDED : [])];
        expect(Object.values(partsOf(job, extended)!).flat().sort(), `${job} extended ${extended}`).toEqual([...all].sort());
      }
    }
  });

  it("starts exactly the parts of ci/browser.mjs, lets each of them finish and checks their reports before the image", () => {
    expect(Object.keys(jobs).filter((id) => jobs[id].strategy).sort()).toEqual(Object.keys(PARTS).sort());
    for (const id of Object.keys(PARTS)) {
      expect(jobs[id].steps!.find((s) => s.run?.includes("$PART"))!.env, id).toEqual({ PART: "${{ matrix.part }}" });
      const { matrix, "fail-fast": failFast } = jobs[id].strategy!;
      const lists = typeof matrix.part === "string" ? [...matrix.part.matchAll(/'(\[[^']+\])'/g)].map((m) => JSON.parse(m[1])) : [matrix.part, matrix.part];
      expect(failFast, id).toBe(false);
      expect(lists, id).toEqual([Object.keys(partsOf(id, true)!), Object.keys(partsOf(id, false)!)]);
      for (const step of jobs[id].steps!.filter((s) => s.uses?.startsWith("actions/upload-artifact"))) expect(step.with!.name).toMatch(/-\$\{\{ matrix\.part \}\}$/);
    }
    const runs = jobs.image.steps!.map((s) => s.run);
    expect(runs.indexOf("node ci/check-report.mjs parts .data/ci/parts")).toBeGreaterThan(0);
    expect(runs.indexOf("node ci/check-report.mjs parts .data/ci/parts")).toBeLessThan(runs.indexOf("node ci/run.mjs image"));
  });
});

describe("rights and supply chain in every workflow", () => {
  const files = readdirSync(".github/workflows");
  it.each(files)("%s reads only, pins every action and keeps no Git credentials", (file) => {
    const workflow = read(file);
    expect(workflow.permissions).toEqual({ contents: "read" });
    for (const [id, job] of Object.entries(workflow.jobs as Record<string, Job>)) {
      expect(job["continue-on-error"], id).toBeUndefined();
      for (const step of job.steps ?? []) {
        if (step.uses) expect(step.uses, `${file} ${id}`).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
        // The Actions policy of the repository: only GitHub, the own organisation and three named actions.
        if (step.uses) expect(step.uses, `${file} ${id}`).toMatch(/^((actions|github|OutfitNoise)\/[\w.-]+|docker\/login-action|docker\/setup-buildx-action|pnpm\/action-setup)@/);
        if (step.uses?.startsWith("actions/checkout")) expect(step.with?.["persist-credentials"], `${file} ${id}`).toBe(false);
        // Untrusted text such as a pull request title only reaches scripts through the environment.
        if (step.run) expect(step.run, `${file} ${id}`).not.toMatch(/\$\{\{\s*github\.(event\.(pull_request|issue|comment|head_commit)|head_ref)/);
      }
    }
    const text = readFileSync(`.github/workflows/${file}`, "utf8");
    for (const line of text.split("\n").filter((l) => /uses: \S+@[0-9a-f]{40}/.test(l))) expect(line, file).toMatch(/# v\d/);
  });

  it("gives write rights only to the release jobs that need them", () => {
    for (const file of files) {
      for (const [id, job] of Object.entries(read(file).jobs as Record<string, Job>)) {
        const rights = JSON.stringify(job.permissions ?? {});
        if (/write/.test(rights)) expect(`${file}:${id}`).toMatch(/^(publish\.yml:(publish|release_page)|weekly\.yml:report|pr-summary\.yml:summary)$/);
      }
    }
    expect(JSON.stringify(ci)).not.toMatch(/secrets\.|packages: write|id-token/);
  });

  it("tests a tag completely and publishes nothing with it", () => {
    const release = read("release.yml");
    expect(Object.keys(release.on)).toEqual(["push", "workflow_dispatch"]);
    expect(release.on.push.tags.every((t: string) => t.startsWith("v[0-9]"))).toBe(true);
    expect(release.on.push.branches).toBeUndefined();
    expect(Object.keys(release.jobs)).toEqual(["resolve", "ci"]);
    expect(release.jobs.ci.uses).toBe("./.github/workflows/ci.yml");
    expect(release.jobs.ci.with.extended).toBe(true);
    expect(release.jobs.ci.with.version).toContain("needs.resolve.outputs.version");
  });

  it("publishes only when started by hand with a version, with the image of the tested run", () => {
    const publish = read("publish.yml");
    expect(Object.keys(publish.on)).toEqual(["workflow_dispatch"]);
    expect(publish.on.workflow_dispatch.inputs.version.required).toBe(true);
    expect(publish.concurrency).toEqual({ group: "release", "cancel-in-progress": false });
    expect(publish.jobs.publish.needs).toEqual(["resolve"]);
    const steps: Step[] = publish.jobs.publish.steps;
    expect(steps.find((s) => s.uses?.startsWith("actions/checkout"))?.with?.ref).toBe("${{ needs.resolve.outputs.sha }}");
    expect(steps.find((s) => s.uses?.startsWith("actions/download-artifact"))?.with).toMatchObject({ name: "image-artifact", "run-id": "${{ needs.resolve.outputs.run }}" });
    // The release page appears only after the image is in the registry, and its job cannot write packages.
    expect(publish.jobs.release_page.needs).toEqual(["resolve", "publish"]);
    expect(publish.jobs.release_page.permissions).toEqual({ contents: "write" });
    // Discord hears of a stable version once, when its page is new, and no other job sees the address.
    expect(publish.jobs.discord.needs).toEqual(["resolve", "publish", "release_page"]);
    expect(publish.jobs.discord.if).toBe("needs.resolve.outputs.stable == 'true' && needs.release_page.outputs.created == 'true'");
    expect(publish.jobs.discord.permissions).toEqual({ contents: "read" });
    for (const file of files) expect(readFileSync(`.github/workflows/${file}`, "utf8").split("secrets.DISCORD_RELEASE_WEBHOOK").length - 1, file).toBe(file === "publish.yml" ? 1 : 0);
    // No workflow reaches a server. The operator updates by hand.
    expect(Object.keys(publish.jobs)).toEqual(["resolve", "publish", "release_page", "discord"]);
    for (const file of files.filter((f) => f !== "publish.yml")) expect(readFileSync(`.github/workflows/${file}`, "utf8"), file).not.toMatch(/docker push|crane push|ci\/publish\.mjs|packages: write/);
  });
});

describe("AI summary of pull requests", () => {
  const summary = read("pr-summary.yml");
  const job = summary.jobs.summary;

  it("runs only after CI of a pull request from this repository and stays out of the merge gate", () => {
    expect(summary.on).toEqual({ workflow_run: { workflows: ["CI"], types: ["completed"] } });
    expect(job.if).toContain("github.event.workflow_run.head_repository.full_name == github.repository");
    expect(job.if).toContain("github.event.workflow_run.event == 'pull_request'");
    expect(Object.keys(summary.jobs)).toEqual(["summary"]);
    expect(REQUIRED).not.toContain("summary");
  });

  it("can only read code and comment, and only this workflow sees the Claude token", () => {
    expect(job.permissions).toEqual({ contents: "read", checks: "read", "pull-requests": "write" });
    const claude = (job.steps as Step[]).find((s) => s.run?.includes("claude -p"))!;
    // The CLI comes with a fixed version, from a step without the token, so install scripts never see it.
    const install = (job.steps as Step[]).find((s) => s.run?.startsWith("npm install"))!;
    expect(install.run).toMatch(/^npm install --global --no-fund --no-audit @anthropic-ai\/claude-code@\d+\.\d+\.\d+$/);
    expect(install.env).toBeUndefined();
    expect(claude.run).not.toContain("npm");
    // Text of a pull request can carry instructions: Claude has no shell, no GitHub token and no settings of the repository.
    expect(job.env.GH_TOKEN).toBeUndefined();
    expect(claude.env).toEqual({ CLAUDE_CODE_OAUTH_TOKEN: "${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}" });
    expect(claude.run).toContain('--tools "Read,Grep,Glob" --setting-sources "" --strict-mcp-config');
    expect(claude.run).not.toMatch(/allowedTools|Bash|dangerously|permission-mode/);
    // Code of the pull request never lands in the job that holds the token.
    expect((job.steps as Step[]).find((s) => s.uses?.startsWith("actions/checkout"))?.with?.ref).toBeUndefined();
    const post = (job.steps as Step[]).find((s) => s.run?.includes("gh pr comment"))!;
    expect(post.run).toContain('grep -qF -- "$secret"');
    for (const file of readdirSync(".github/workflows")) expect(readFileSync(`.github/workflows/${file}`, "utf8").includes("CLAUDE_CODE_OAUTH_TOKEN"), file).toBe(file === "pr-summary.yml");
  });
});

/** Runs the real script of the gate with synthetic results, as GitHub would hand them over. */
function gate(results: Record<string, string>) {
  const script = jobs.merge_gate.steps![0].run!.replace(/^node <<'NODE'\n/, "").replace(/\nNODE\n?$/, "");
  const summary = path.join(mkdtempSync(path.join(os.tmpdir(), "gate-")), "summary.md");
  const needsContext = Object.fromEntries(Object.entries(results).map(([id, result]) => [id, { result, outputs: {} }]));
  const run = spawnSync(process.execPath, ["-e", script], { env: { ...process.env, JOBS: JSON.stringify(needsContext), GITHUB_STEP_SUMMARY: summary }, encoding: "utf8" });
  return { passed: run.status === 0, summary: readFileSync(summary, "utf8") };
}
const allGreen = () => Object.fromEntries(REQUIRED.map((id) => [id, "success"]));

describe("decision of the merge gate", () => {
  it("passes when every required job succeeded", () => {
    const result = gate(allGreen());
    expect(result.passed).toBe(true);
    expect(result.summary).toContain("| scan | success |");
  });
  it.each(["failure", "cancelled", "skipped", "neutral"])("blocks when one job reports %s", (status) => {
    for (const id of REQUIRED) expect(gate({ ...allGreen(), [id]: status }).passed, `${id} ${status}`).toBe(false);
  });
  it("blocks when a job is missing or an unknown one appears", () => {
    const { smoke, ...rest } = allGreen();
    void smoke;
    const missing = gate(rest);
    expect(missing.passed).toBe(false);
    expect(missing.summary).toContain("| smoke | missing |");
    expect(gate({ ...allGreen(), deploy: "success" }).passed).toBe(false);
  });
});

describe("ruleset template", () => {
  it("requires the gate under its exact name, from GitHub Actions, on the current target branch", () => {
    const ruleset = JSON.parse(readFileSync(".github/rulesets/main.json", "utf8"));
    const checks = ruleset.rules.find((r: { type: string }) => r.type === "required_status_checks").parameters;
    expect(checks.required_status_checks).toEqual([{ context: jobs.merge_gate.name, integration_id: 15368 }]);
    expect(checks.strict_required_status_checks_policy).toBe(true);
    expect(ruleset.rules.map((r: { type: string }) => r.type)).toEqual(expect.arrayContaining(["deletion", "non_fast_forward", "pull_request"]));
    expect(ruleset.bypass_actors).toEqual([]);
  });
});
