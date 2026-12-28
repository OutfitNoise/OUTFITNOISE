// The build artefact and the image, each built once and checked wherever it is used.
//   node ci/artifact.mjs build     production build -> .data/ci/artifact/{app.oci.tar,manifest.json}
//   node ci/artifact.mjs verify    checks the artefact against this checkout and starts nothing
//   node ci/artifact.mjs image     final image from exactly this artefact -> .data/ci/image/{image.tar,manifest.json}
//   node ci/artifact.mjs load      checks the image archive and loads it into Docker
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { git, isMain, json, sha256 } from "./util.mjs";

const ROOT = ".data/ci";
export const ARTIFACT = `${ROOT}/artifact`;
export const IMAGE = `${ROOT}/image`;
const PLATFORM = "linux/amd64";
const docker = (...args) => execFileSync("docker", args, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "inherit"] }).trim();
const head = () => git("rev-parse", "HEAD");
const short = (sha) => sha.slice(0, 12);

/** Hash of every file and link below /app, computed inside a container, so that file modes and links count as they ship. */
const TREE = `
const fs = require("node:fs"), crypto = require("node:crypto"), path = require("node:path");
const out = crypto.createHash("sha256"), names = [];
const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
  const p = path.join(dir, e.name), s = fs.lstatSync(p);
  if (e.isDirectory()) walk(p);
  else { names.push(p); out.update(p + "\\0" + (s.mode & 0o777).toString(8) + "\\0" + (e.isSymbolicLink() ? "link:" + fs.readlinkSync(p) : crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex")) + "\\n"); }
} };
walk("/app");
// Nothing private may reach the browser: no names of server settings, no key-like values.
const leaks = [];
for (const p of names.filter((n) => n.startsWith("/app/.next/static/") || n.startsWith("/app/public/"))) {
  if (!/\\.(js|css|html|json|map|webmanifest)$/.test(p)) continue;
  const text = fs.readFileSync(p, "utf8");
  for (const word of ["BETTER_AUTH_SECRET", "ENCRYPTION_KEY", "DB_PASSWORD", "AUTH_DB_PASSWORD", "DB_ADMIN", "SETUP_TOKEN", "SMTP_URL", "DEFAULT_AI_API_KEY", "BEGIN PRIVATE KEY"]) if (text.includes(word)) leaks.push(p + ": " + word);
  if (/\\bsk-[A-Za-z0-9_-]{16,}/.test(text)) leaks.push(p + ": key-like value");
}
console.log(JSON.stringify({ tree: out.digest("hex"), files: names.length, node: process.version, leaks }));`;
export function inspectTree(image) {
  const run = spawnSync("docker", ["run", "--rm", "-i", "--network", "none", "--entrypoint", "node", image, "-"], { input: TREE, encoding: "utf8", maxBuffer: 1 << 24 });
  if (run.status !== 0) throw new Error(`Cannot read the file tree of ${image}: ${run.stderr.slice(0, 300)}`);
  return JSON.parse(run.stdout);
}

/** OCI archive -> layout directory, returns the digest of its one manifest. */
function unpack(archive, dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  const { manifests } = json(`${dir}/index.json`);
  if (manifests.length !== 1 || manifests[0].platform?.architecture !== "amd64") throw new Error(`${archive}: expected exactly one manifest for ${PLATFORM}`);
  return manifests[0].digest;
}
const context = (dir, digest) => `artifact=oci-layout://${path.resolve(dir)}@${digest}`;

/** Throw-away image that starts the artefact for the browser jobs. */
function harness(layout, digest, sha) {
  const tag = `outfitnoise-harness:${short(sha)}`;
  mkdirSync(`${ROOT}/empty`, { recursive: true });
  docker("buildx", "build", "--quiet", "--load", "--provenance=false", "--platform", PLATFORM, "-f", "ci/harness.Dockerfile", "--build-context", context(layout, digest), "-t", tag, `${ROOT}/empty`);
  return tag;
}

export async function build() {
  const sha = head();
  if (git("status", "--porcelain", "--untracked-files=no") && process.env.CI) throw new Error("The checkout has changes. Only a clean state is built.");
  rmSync(ARTIFACT, { recursive: true, force: true });
  mkdirSync(ARTIFACT, { recursive: true });
  const archive = `${ARTIFACT}/app.oci.tar`;
  docker("buildx", "build", "--target", "artifact", "--provenance=false", "--platform", PLATFORM, "--output", `type=oci,dest=${archive}`, ".");
  const digest = unpack(archive, `${ROOT}/layout`);
  const tag = harness(`${ROOT}/layout`, digest, sha);
  const tree = inspectTree(tag);
  if (tree.leaks.length) throw new Error(`Private values in the browser code:\n${tree.leaks.join("\n")}`);
  const base = readFileSync("Dockerfile", "utf8").match(/^FROM (\S+) AS base$/m)[1];
  const manifest = {
    sha, lockfile: await sha256("pnpm-lock.yaml"), runtime: base, node: tree.node, platform: PLATFORM,
    archive: { file: "app.oci.tar", sha256: await sha256(archive) }, ociManifest: digest, tree: tree.tree, files: tree.files,
    run: process.env.GITHUB_RUN_ID ? `${process.env.GITHUB_RUN_ID}/${process.env.GITHUB_RUN_ATTEMPT}` : "local", created: new Date().toISOString(),
  };
  writeFileSync(`${ARTIFACT}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  console.log(`Artifact ${short(sha)}: ${tree.files} files, archive ${manifest.archive.sha256.slice(0, 12)}, manifest ${digest.slice(7, 19)}.`);
}

/** Checks SHA, lockfile, archive and file tree. Returns the harness image tag. */
export async function verify({ start = true } = {}) {
  if (!existsSync(`${ARTIFACT}/manifest.json`)) throw new Error(`${ARTIFACT}/manifest.json is missing. The artifact comes from the build job of the same run.`);
  const manifest = json(`${ARTIFACT}/manifest.json`);
  const sha = head();
  const problems = [];
  if (manifest.sha !== sha) problems.push(`The artifact belongs to ${short(manifest.sha)}, checked out is ${short(sha)}`);
  if (manifest.lockfile !== await sha256("pnpm-lock.yaml")) problems.push("The artifact was built with another pnpm-lock.yaml");
  if (manifest.platform !== PLATFORM) problems.push(`Platform ${manifest.platform}, expected ${PLATFORM}`);
  const archive = `${ARTIFACT}/${manifest.archive.file}`;
  if (!existsSync(archive) || manifest.archive.sha256 !== await sha256(archive)) problems.push("The checksum of the archive is wrong");
  if (problems.length) throw new Error(problems.join("\n"));
  const digest = unpack(archive, `${ROOT}/layout`);
  if (digest !== manifest.ociManifest) throw new Error("The OCI manifest of the archive differs from the manifest");
  if (!start) return null;
  const tag = harness(`${ROOT}/layout`, digest, sha);
  if (inspectTree(tag).tree !== manifest.tree) throw new Error("The file tree of the started artifact differs from the built one");
  console.log(`Artifact ${short(sha)} checked: archive, manifest and file tree match.`);
  return tag;
}

export async function image() {
  await verify({ start: false });
  const manifest = json(`${ARTIFACT}/manifest.json`);
  const sha = manifest.sha;
  rmSync(IMAGE, { recursive: true, force: true });
  mkdirSync(IMAGE, { recursive: true });
  const version = process.env.IMAGE_VERSION || "0.0.0-ci";
  const tag = `outfitnoise:ci-${short(sha)}`;
  const source = process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL}/${process.env.GITHUB_REPOSITORY}` : "local";
  const archive = `${IMAGE}/image.tar`;
  // Same Dockerfile as for self-builders, but the stage "artifact" is the tested archive. Nothing is compiled again.
  docker("buildx", "build", "--target", "run", "--provenance=false", "--platform", PLATFORM, "--build-context", context(`${ROOT}/layout`, manifest.ociManifest),
    "--build-arg", `APP_VERSION=${version}`, "--label", `org.opencontainers.image.revision=${sha}`, "--label", `org.opencontainers.image.version=${version}`, "--label", `org.opencontainers.image.source=${source}`,
    "--label", "org.opencontainers.image.title=OUTFITNOISE", "--label", `org.opencontainers.image.licenses=${json("package.json").license}`,
    "--output", `type=docker,oci-mediatypes=true,dest=${archive},name=${tag}`, ".");
  const layout = `${ROOT}/image-layout`;
  const digest = unpack(archive, layout);
  const result = { sha, tag, version, platform: PLATFORM, archive: { file: "image.tar", sha256: await sha256(archive) }, ociManifest: digest, artifact: manifest.ociManifest, tree: manifest.tree };
  writeFileSync(`${IMAGE}/manifest.json`, `${JSON.stringify(result, null, 2)}\n`);
  await load();
  const config = JSON.parse(docker("image", "inspect", tag, "--format", "{{json .Config}}"));
  const problems = [];
  if (inspectTree(tag).tree !== manifest.tree) problems.push("The image contains another file tree than the tested artifact");
  if (!config.Env?.includes(`APP_VERSION=${version}`)) problems.push("The app in the image does not know its version");
  if (!config.User || /^(root|0)(:|$)/.test(config.User)) problems.push("The image runs as root");
  if (!config.Healthcheck?.Test?.length) problems.push("The image has no health check");
  if (spawnSync("docker", ["run", "--rm", "--entrypoint", "sh", tag, "-c", "command -v npm || command -v npx || command -v corepack"]).status === 0) problems.push("The image contains a package manager");
  if (problems.length) throw new Error(problems.join("\n"));
  console.log(`Image ${tag}: manifest ${digest}, archive ${result.archive.sha256.slice(0, 12)}, same file tree as the artifact.`);
}

/** Smoke and scan use exactly this archive: checksum, manifest digest and SHA are checked before Docker sees it. */
export async function load() {
  const manifest = json(`${IMAGE}/manifest.json`);
  if (manifest.sha !== head()) throw new Error(`The image belongs to ${short(manifest.sha)}, checked out is ${short(head())}`);
  const archive = `${IMAGE}/${manifest.archive.file}`;
  if (manifest.archive.sha256 !== await sha256(archive)) throw new Error("The checksum of the image archive is wrong");
  if (unpack(archive, `${ROOT}/image-layout`) !== manifest.ociManifest) throw new Error("The OCI manifest of the image archive differs");
  docker("load", "--quiet", "-i", archive);
  return manifest;
}

if (isMain(import.meta.url)) {
  const command = { build, verify, image, load }[process.argv[2]];
  if (!command) { console.error("node ci/artifact.mjs build|verify|image|load"); process.exit(2); }
  try { await command(); } catch (error) { console.error(`✗ ${error.message}`); process.exitCode = 1; }
}
