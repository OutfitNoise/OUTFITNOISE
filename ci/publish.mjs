// Release job: pushes the tested image archive unchanged and checks the digest before and after. Runs only in publish.yml.
// Tags never move: the version and the commit tag are written once. "latest" only moves forward, and only for stable versions.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { load } from "./artifact.mjs";
import { isMissing, movesLatest, releaseTags } from "./release.mjs";
import { IMAGES } from "./util.mjs";

const { SHA, VERSION, STABLE, GITHUB_REPOSITORY, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
const repository = `ghcr.io/${GITHUB_REPOSITORY.toLowerCase()}`;
// As the user of the job: the login file of docker/login-action is readable for its owner only.
const user = process.getuid ? ["--user", `${process.getuid()}:${process.getgid()}`] : [];
const crane = (...args) => {
  const run = spawnSync("docker", ["run", "--rm", ...user, "-e", "DOCKER_CONFIG=/docker", "-v", `${path.join(os.homedir(), ".docker")}:/docker:ro`, "-v", `${path.resolve(".data/ci")}:/ci:ro`, IMAGES.crane, ...args], { encoding: "utf8" });
  return { ok: run.status === 0, out: run.stdout.trim(), err: run.stderr.trim() };
};
/** The output, or null only when the registry says that it does not exist. Any other error stops: it could hide a published tag. */
const lookup = (...args) => {
  const r = crane(...args);
  if (r.ok) return r.out;
  if (isMissing(r.err)) return null;
  throw new Error(`Die Registry ließ sich nicht lesen: ${r.err.slice(0, 300)}`);
};
const digestOf = (ref) => lookup("digest", ref);

const manifest = await load();
if (manifest.sha !== SHA) throw new Error("Das Image-Archiv gehört zu einem anderen Commit");
if (manifest.version !== VERSION) throw new Error("Das Archiv trägt eine andere Version");
// load() has just calculated this digest from the archive and compared it with the manifest of the tested run.
const DIGEST = manifest.ociManifest;
mkdirSync(".data/ci/image-layout", { recursive: true });

// All tags are checked before the first push, so a conflict never leaves half a release behind.
const tags = releaseTags(VERSION, SHA).map((tag) => `${repository}:${tag}`).map((ref) => ({ ref, existing: digestOf(ref) }));
for (const { ref, existing } of tags) {
  if (existing && existing !== DIGEST) throw new Error(`${ref} gibt es schon mit einem anderen Inhalt. Tags werden nie überschrieben.`);
}
for (const { ref, existing } of tags) {
  if (!existing) {
    const push = crane("push", "/ci/image-layout", ref);
    if (!push.ok) throw new Error(`Push von ${ref} fehlgeschlagen: ${push.err.slice(0, 300)}`);
  }
  if (digestOf(ref) !== DIGEST) throw new Error(`${ref} hat nach dem Push einen anderen Digest`);
}

if (STABLE === "true") {
  const config = lookup("config", `${repository}:latest`);
  const current = config && JSON.parse(config).config?.Labels?.["org.opencontainers.image.version"];
  if (movesLatest(VERSION, current)) {
    const tag = crane("tag", `${repository}@${DIGEST}`, "latest");
    if (!tag.ok || digestOf(`${repository}:latest`) !== DIGEST) throw new Error("latest ließ sich nicht setzen");
  } else console.log(`latest bleibt auf ${current}, ${VERSION} ist nicht neuer.`);
}
const reference = `${repository}@${DIGEST}`;
appendFileSync(GITHUB_OUTPUT, `reference=${reference}\nrepository=${repository}\ndigest=${DIGEST}\n`);
appendFileSync(GITHUB_STEP_SUMMARY, `## Veröffentlicht\n\n- ${repository}:${VERSION}\n- Digest ${DIGEST}\n- Commit ${SHA}\n`);
