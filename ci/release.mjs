// Which commit and which tested image belong to a release version.
//   node ci/release.mjs tag   release.yml: checks the pushed tag (GITHUB_REF)
//   node ci/release.mjs run   publish.yml: checks the version typed by hand (VERSION) and finds the green run of its tag
//   node ci/release.mjs notes publish.yml: writes the text of the GitHub release (VERSION, REFERENCE) to release-notes.md
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { git, isMain } from "./util.mjs";

export const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Version -> commit. The tag must exist, and its commit must be part of main. */
export function resolveTag(version, run = git) {
  if (!VERSION.test(version)) throw new Error(`\"${version}\" is not a version such as 1.2.3 or 1.2.3-rc.1.`);
  let sha;
  try { sha = run("rev-parse", "--verify", `refs/tags/v${version}^{commit}`); } catch { throw new Error(`The tag v${version} does not exist.`); }
  try { run("merge-base", "--is-ancestor", sha, "origin/main"); } catch { throw new Error(`The commit of v${version} is not part of the history of main.`); }
  return { version, sha, stable: !version.includes("-") };
}

/** The newest completely green release run of exactly this tag and commit. A moved tag or another workflow never matches. */
export function pickRun(runs, { version, sha }) {
  const match = runs.filter((r) => r.path?.split("@")[0] === ".github/workflows/release.yml" && r.head_branch === `v${version}` && r.head_sha === sha
    && r.status === "completed" && r.conclusion === "success" && ["push", "workflow_dispatch"].includes(r.event));
  if (!match.length) throw new Error(`v${version} (${sha.slice(0, 12)}) has no completely green run of \"Test release\". Nothing was published.`);
  return match.sort((a, b) => b.id - a.id)[0].id;
}

/** The tested image of that run, as long as GitHub still keeps it. */
export function checkArtifact(artifacts) {
  const image = artifacts.find((a) => a.name === "image-artifact");
  if (!image || image.expired) throw new Error("The tested image of this run has expired (3 days). Start the run of the tag again on GitHub with 'Re-run all jobs'.");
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

/** The text about a version, written by hand: English, then a line with "<!-- Deutsch -->", then German. */
const textFile = (version) => new URL(`../.github/release-notes/${version}.md`, import.meta.url);
export const readText = (version) => (existsSync(textFile(version)) ? readFileSync(textFile(version), "utf8").replaceAll("\r\n", "\n") : null);
export function splitText(text) {
  const parts = text.split(/^<!-- Deutsch -->$/m).map((part) => part.trim());
  if (parts.length !== 2 || parts.some((part) => !part)) throw new Error("The release text needs an English and a German part, with the line <!-- Deutsch --> between them.");
  return parts;
}

const env = (value) => `\`\`\`env\nGARDEROBE_IMAGE=${value}\n\`\`\``;
const INSTALL = [
  {
    title: "Installation and update", latest: "Recommended, always the newest stable version. It changes at the next deployment that pulls the image. Make a backup before that:",
    digest: "Or exactly this version. It changes only when you change the value:", only: "Exactly this pre-release:",
  },
  {
    title: "Installation und Update", latest: "Empfohlen, immer die neueste stabile Version. Sie wechselt beim nächsten Deployment, das das Image neu lädt. Mach vorher ein Backup:",
    digest: "Oder genau diese Version. Sie ändert sich erst, wenn du den Wert änderst:", only: "Genau diese Vorabversion:",
  },
];
/** "latest" of the same image. */
export const latestOf = (reference) => reference.replace(/@.*$/, ":latest");
/** The values to copy. A pre-release never is "latest", so it names only the digest. */
const install = (version, reference, words) => [
  `### ${words.title}`, ...(version.includes("-") ? [words.only] : [words.latest, env(latestOf(reference)), words.digest]), env(reference),
].join("\n\n");

/**
 * The page of the GitHub release, first in English, then in German. Without a written text (only allowed for a pre-release)
 * it lists the commits since the last stable version that people could install. A tag that was never published does not
 * count. `published` are the tags of the existing releases.
 */
export function releaseNotes(version, reference, published, text, run = git) {
  if (text) {
    const [english, german] = splitText(text);
    return `*Deutsche Fassung weiter unten.*\n\n${install(version, reference, INSTALL[0])}\n\n${english}\n\n---\n\n## Deutsch\n\n${install(version, reference, INSTALL[1])}\n\n${german}\n`;
  }
  const earlier = run("tag", "--merged", `v${version}`, "--sort=-v:refname").split("\n");
  const previous = earlier.find((tag) => /^v\d+\.\d+\.\d+$/.test(tag) && tag !== `v${version}` && published.includes(tag));
  const changes = run("log", "--no-merges", "--format=- %s (%h)", previous ? `${previous}..v${version}` : `v${version}`);
  return `${install(version, reference, INSTALL[0])}\n\n### Changes${previous ? ` since ${previous}` : ""}\n\n${changes}\n`;
}

async function api(path) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GH_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/${path}`, { headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json" } });
  if (!response.ok) throw new Error(`GitHub answers ${response.status} for ${path.split("?")[0]}.`);
  return response.json();
}

async function main(mode) {
  const { GITHUB_REF, GITHUB_SHA, GITHUB_OUTPUT } = process.env;
  let result;
  if (mode === "notes") {
    const { version } = resolveTag(process.env.VERSION ?? "");
    if (!/@sha256:[0-9a-f]{64}$/.test(process.env.REFERENCE ?? "")) throw new Error("REFERENCE names no digest.");
    const published = (await api("releases?per_page=100")).filter((r) => !r.draft).map((r) => r.tag_name);
    return writeFileSync("release-notes.md", releaseNotes(version, process.env.REFERENCE, published, readText(version)));
  }
  if (mode === "tag") {
    if (!GITHUB_REF?.startsWith("refs/tags/v")) throw new Error(`A release starts only from a tag such as v1.2.3, not from ${GITHUB_REF}.`);
    result = resolveTag(GITHUB_REF.slice("refs/tags/v".length));
    if (result.sha !== GITHUB_SHA) throw new Error("The tag does not point to the commit of this run.");
    // Checked before the long test run, so that a missing text does not show up only after the image is published.
    const text = readText(result.version);
    if (text) splitText(text);
    else if (result.stable) throw new Error(`The text .github/release-notes/${result.version}.md is missing.`);
  } else if (mode === "run") {
    // The workflow and its checks come from main, never from another branch.
    if (GITHUB_REF !== "refs/heads/main") throw new Error("Releases are published from main only.");
    result = resolveTag((process.env.VERSION ?? "").trim().replace(/^v/, ""));
    const { workflow_runs: runs } = await api(`actions/workflows/release.yml/runs?head_sha=${result.sha}&per_page=100`);
    result.run = pickRun(runs, result);
    checkArtifact((await api(`actions/runs/${result.run}/artifacts?per_page=100`)).artifacts);
  } else throw new Error("node ci/release.mjs tag|run|notes");
  appendFileSync(GITHUB_OUTPUT, Object.entries(result).map(([k, v]) => `${k}=${v}\n`).join(""));
  console.log(`v${result.version}, commit ${result.sha.slice(0, 12)}${result.run ? `, tested in run ${result.run}` : ""}`);
}

if (isMain(import.meta.url)) {
  try { await main(process.argv[2]); } catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; }
}
