import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { parseEnv } from "node:util";
import type { Stack } from "../../ops/stack.mjs";

/** Fills a fresh test stack with the seeded synthetic accounts of the development database, through the real restore script. */
export function startWithDevData(s: Stack, dir: string): void {
  const dev = parseEnv(readFileSync(".env.local", "utf8")) as Record<string, string>;
  const sh = (...args: string[]) => execFileSync("sh", args, { encoding: "utf8", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
  s.prepare({ SERVICE_REALBASE64_32_AIKEY: dev.ENCRYPTION_KEY, SERVICE_REALBASE64_32_MEDIAKEY: dev.MEDIA_ENCRYPTION_KEY });
  s.down();
  s.up();
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const media = dev.MEDIA_ROOT.replaceAll("\\", "/").replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`);
  sh("-c", `docker exec garderobe-dev-postgresql-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > ${dir}/database.dump && tar -C "$1" -cf ${dir}/media.tar . && cd ${dir} && sha256sum database.dump media.tar > SHA256SUMS`, "sh", media);
  sh("ops/restore.sh", s.id("garderobe"), s.id("postgresql"), dir);
  rmSync(dir, { recursive: true, force: true });
}
