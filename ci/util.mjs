// Small helpers of the pipeline scripts.
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const git = (...args) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "pipe"] }).trimEnd();
/** Every file that is, or would be, in the repository. */
export const files = () => git("ls-files", "-co", "--exclude-standard").split("\n").filter((f) => existsSync(f));
export const json = (file) => JSON.parse(readFileSync(file, "utf8"));
export const isMain = (url) => Boolean(process.argv[1]) && url === pathToFileURL(process.argv[1]).href;

export async function sha256(file) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) hash.update(part);
  return hash.digest("hex");
}

/** Prints every problem and ends the script with an error if there is one. */
export function finish(problems, success) {
  for (const problem of problems) console.error(`✗ ${problem}`);
  if (problems.length) process.exitCode = 1;
  else console.log(success);
}

/** Commit that the current state is compared with: the target branch of a pull request, the state before a push, or master. */
export function mergeBase() {
  const wanted = process.env.CI_BASE;
  if (wanted && !/^0+$/.test(wanted)) {
    try { return git("merge-base", wanted, "HEAD"); } catch { throw new Error(`The base ${wanted} is missing in the checkout. The job needs fetch-depth: 0 and the target branch.`); }
  }
  for (const ref of ["origin/HEAD", "origin/master"]) {
    try {
      const base = git("merge-base", ref, "HEAD");
      // On the default branch itself the merge base is the current commit, so its parent counts, except for local changes.
      if (base !== git("rev-parse", "HEAD") || git("status", "--porcelain")) return base;
      return git("rev-parse", "HEAD^");
    } catch { /* try the next one */ }
  }
  throw new Error("There is no base to compare with. Get the target branch with git fetch or set CI_BASE.");
}

/** Pinned tools. They run as containers, so everybody uses the same version. */
export const IMAGES = json(new URL("./tools.json", import.meta.url));

/** Runs a tool with the repository mounted read-only at /repo. */
export function tool(name, args, { mounts = [], ...options } = {}) {
  const user = process.getuid ? ["--user", `${process.getuid()}:${process.getgid()}`] : [];
  const result = spawnSync("docker", ["run", "--rm", ...user, "-e", "HOME=/tmp", "-v", `${process.cwd()}:/repo:ro`, ...mounts.flatMap((m) => ["-v", m]), "-w", "/repo", IMAGES[name], ...args], { encoding: "utf8", maxBuffer: 1 << 28, ...options });
  if (result.error) throw result.error;
  return result;
}
