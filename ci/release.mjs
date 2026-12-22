// Which commit and which tested image belong to a release version.
//   node ci/release.mjs tag   release.yml: checks the pushed tag (GITHUB_REF)
//   node ci/release.mjs run   publish.yml: checks the version typed by hand (VERSION) and finds the green run of its tag
//   node ci/release.mjs notes publish.yml: writes the text of the GitHub release (VERSION, REFERENCE) to release-notes.md
import { appendFileSync, writeFileSync } from "node:fs";
import { git, isMain } from "./util.mjs";

const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Version -> commit. The tag must exist, and its commit must be part of master. */
export function resolveTag(version, run = git) {
  if (!VERSION.test(version)) throw new Error(`„${version}“ ist keine Version wie 1.2.3 oder 1.2.3-rc.1.`);
  let sha;
  try { sha = run("rev-parse", "--verify", `refs/tags/v${version}^{commit}`); } catch { throw new Error(`Den Tag v${version} gibt es nicht.`); }
  try { run("merge-base", "--is-ancestor", sha, "origin/master"); } catch { throw new Error(`Der Commit von v${version} gehört nicht zur Historie von master.`); }
  return { version, sha, stable: !version.includes("-") };
}

/** The newest completely green release run of exactly this tag and commit. A moved tag or another workflow never matches. */
export function pickRun(runs, { version, sha }) {
  const match = runs.filter((r) => r.path?.split("@")[0] === ".github/workflows/release.yml" && r.head_branch === `v${version}` && r.head_sha === sha
    && r.status === "completed" && r.conclusion === "success" && ["push", "workflow_dispatch"].includes(r.event));
  if (!match.length) throw new Error(`Für v${version} (${sha.slice(0, 12)}) gibt es keinen vollständig grünen Lauf von „Release prüfen“. Es wurde nichts veröffentlicht.`);
  return match.sort((a, b) => b.id - a.id)[0].id;
}

/** The tested image of that run, as long as GitHub still keeps it. */
export function checkArtifact(artifacts) {
  const image = artifacts.find((a) => a.name === "image-artifact");
  if (!image || image.expired) throw new Error("Das geprüfte Image dieses Laufs ist abgelaufen (3 Tage). Starte in GitHub den Lauf des Tags mit „Re-run all jobs“ neu.");
}

/**
 * The fixed tags of a release: version and commit. The version is a label inside the image, so a pre-release and the
 * stable version of the same commit have different digests. A pre-release therefore keeps its suffix in the commit tag.
 */
export function releaseTags(version, sha) {
  const suffix = version.includes("-") ? version.slice(version.indexOf("-")) : "";
  return [version, `sha-${sha.slice(0, 12)}${suffix}`];
}

/** The registry answered, and the tag or the repository does not exist. */
export const isMissing = (error) => /MANIFEST_UNKNOWN|NAME_UNKNOWN/.test(error);

/** "latest" only moves to a higher stable version. A label that is no version comes from the time before releases and gives way. */
export function movesLatest(version, current) {
  if (!/^\d+\.\d+\.\d+$/.test(current ?? "")) return true;
  const [a, b] = [version, current].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

/** The text of the GitHub release: how to install this image, and the commits since the last stable version. */
export function releaseNotes(version, reference, run = git) {
  let previous = null;
  try { previous = run("describe", "--tags", "--abbrev=0", "--match", "v[0-9]*", "--exclude", "*-*", `v${version}^`); } catch { /* The first release has no earlier version. */ }
  const changes = run("log", "--no-merges", "--format=- %s (%h)", previous ? `${previous}..v${version}` : `v${version}`);
  return `## Installation\n\nAls \`GARDEROBE_IMAGE\` eintragen:\n\n\`\`\`\n${reference}\n\`\`\`\n\n## Änderungen${previous ? ` seit ${previous}` : ""}\n\n${changes}\n`;
}

async function api(path) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/${path}`, { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`GitHub antwortet mit ${response.status} auf ${path.split("?")[0]}.`);
  return response.json();
}

async function main(mode) {
  const { GITHUB_REF, GITHUB_SHA, GITHUB_OUTPUT } = process.env;
  let result;
  if (mode === "notes") {
    const { version } = resolveTag(process.env.VERSION ?? "");
    if (!/@sha256:[0-9a-f]{64}$/.test(process.env.REFERENCE ?? "")) throw new Error("REFERENCE nennt keinen Digest.");
    return writeFileSync("release-notes.md", releaseNotes(version, process.env.REFERENCE));
  }
  if (mode === "tag") {
    if (!GITHUB_REF?.startsWith("refs/tags/v")) throw new Error(`Ein Release startet nur von einem Tag wie v1.2.3, nicht von ${GITHUB_REF}.`);
    result = resolveTag(GITHUB_REF.slice("refs/tags/v".length));
    if (result.sha !== GITHUB_SHA) throw new Error("Der Tag zeigt nicht auf den Commit dieses Laufs.");
  } else if (mode === "run") {
    // The workflow and its checks come from master, never from another branch.
    if (GITHUB_REF !== "refs/heads/master") throw new Error("Veröffentlicht wird nur von master aus.");
    result = resolveTag((process.env.VERSION ?? "").trim().replace(/^v/, ""));
    const { workflow_runs: runs } = await api(`workflows/release.yml/runs?head_sha=${result.sha}&per_page=100`);
    result.run = pickRun(runs, result);
    checkArtifact((await api(`runs/${result.run}/artifacts?per_page=100`)).artifacts);
  } else throw new Error("node ci/release.mjs tag|run|notes");
  appendFileSync(GITHUB_OUTPUT, Object.entries(result).map(([k, v]) => `${k}=${v}\n`).join(""));
  console.log(`v${result.version}, Commit ${result.sha.slice(0, 12)}${result.run ? `, geprüft in Lauf ${result.run}` : ""}`);
}

if (isMain(import.meta.url)) {
  try { await main(process.argv[2]); } catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; }
}
