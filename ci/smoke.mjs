// Job smoke: loads exactly the checked image archive and runs both installations, then the operations drill on the Coolify copy.
import { spawnSync } from "node:child_process";
import { load } from "./artifact.mjs";
import { isMain } from "./util.mjs";

if (isMain(import.meta.url)) {
  try {
    const { tag } = await load();
    const env = { ...process.env, GARDEROBE_IMAGE: tag };
    for (const script of ["tests/ops/smoke.mts", "tests/ops/drill.mts"]) {
      const run = spawnSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", script], { stdio: "inherit", env });
      if (run.status !== 0) { process.exitCode = 1; break; }
    }
  } catch (error) {
    console.error(`✗ ${error.message}`);
    process.exitCode = 1;
  }
}
