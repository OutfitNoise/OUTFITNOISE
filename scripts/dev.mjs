// Starts everything for local development: env file, database, migrations, dev server.
import { spawnSync, spawn } from "node:child_process";

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status ?? 1);
};
run(process.execPath, ["scripts/dev-env.mjs"]);
run("docker", ["compose", "--env-file", ".env.local", "-f", "compose.dev.yaml", "up", "-d", "--wait"]);
run(process.execPath, ["--env-file=.env.local", "scripts/migrate.mjs"]);
process.loadEnvFile(".env.local");
spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", process.env.PORT ?? "3200"], { stdio: "inherit" }).on(
  "exit",
  (code) => process.exit(code ?? 0),
);
