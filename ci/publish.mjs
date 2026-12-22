// Release job: pushes the tested image archive unchanged and checks the digest before and after. Runs only in release.yml.
// Tags never move: 1.2.3 and sha-<commit> are written once. "latest" only moves forward, and only for stable versions.
import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { load } from "./artifact.mjs";
import { IMAGES } from "./util.mjs";

const { SHA, VERSION, STABLE, DIGEST, GITHUB_REPOSITORY, GITHUB_OUTPUT, GITHUB_STEP_SUMMARY } = process.env;
const repository = `ghcr.io/${GITHUB_REPOSITORY.toLowerCase()}`;
const crane = (...args) => {
  const run = spawnSync("docker", ["run", "--rm", "-e", "DOCKER_CONFIG=/docker", "-v", `${path.join(os.homedir(), ".docker")}:/docker:ro`, "-v", `${path.resolve(".data/ci")}:/ci:ro`, IMAGES.crane, ...args], { encoding: "utf8" });
  return { ok: run.status === 0, out: run.stdout.trim(), err: run.stderr.trim() };
};
const digestOf = (ref) => { const r = crane("digest", ref); return r.ok ? r.out : null; };
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split(".").map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

const manifest = await load();
if (manifest.sha !== SHA) throw new Error("Das Image-Archiv gehört zu einem anderen Commit");
if (manifest.ociManifest !== DIGEST) throw new Error("Das Archiv hat einen anderen Digest als der geprüfte Lauf meldet");
if (manifest.version !== VERSION) throw new Error("Das Archiv trägt eine andere Version");
mkdirSync(".data/ci/image-layout", { recursive: true });

for (const tag of [VERSION, `sha-${SHA.slice(0, 12)}`]) {
  const ref = `${repository}:${tag}`;
  const existing = digestOf(ref);
  if (existing && existing !== DIGEST) throw new Error(`${ref} gibt es schon mit einem anderen Inhalt. Tags werden nie überschrieben.`);
  if (!existing) {
    const push = crane("push", "/ci/image-layout", ref);
    if (!push.ok) throw new Error(`Push von ${ref} fehlgeschlagen: ${push.err.slice(0, 300)}`);
  }
  if (digestOf(ref) !== DIGEST) throw new Error(`${ref} hat nach dem Push einen anderen Digest`);
}

if (STABLE === "true") {
  const config = crane("config", `${repository}:latest`);
  const current = config.ok ? JSON.parse(config.out).config?.Labels?.["org.opencontainers.image.version"] : null;
  if (!current || newer(VERSION, current)) {
    const tag = crane("tag", `${repository}@${DIGEST}`, "latest");
    if (!tag.ok || digestOf(`${repository}:latest`) !== DIGEST) throw new Error("latest ließ sich nicht setzen");
  } else console.log(`latest bleibt auf ${current}, ${VERSION} ist nicht neuer.`);
}
const reference = `${repository}@${DIGEST}`;
appendFileSync(GITHUB_OUTPUT, `reference=${reference}\nrepository=${repository}\n`);
appendFileSync(GITHUB_STEP_SUMMARY, `## Veröffentlicht\n\n- ${repository}:${VERSION}\n- Digest ${DIGEST}\n- Commit ${SHA}\n`);
