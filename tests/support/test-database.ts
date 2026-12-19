// Starts a throwaway PostgreSQL container, migrates it and points the app's own env variables at it.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { migrate } from "../../scripts/migrate.mjs";

const docker = (...args: string[]) => execFileSync("docker", args, { encoding: "utf8" }).trim();

export type TestEnv = Record<string, string>;
declare module "vitest" {
  interface ProvidedContext {
    testEnv: TestEnv;
  }
}

export async function startDatabase() {
  const password = randomBytes(12).toString("hex");
  const id = docker(
    "run", "-d", "--rm", "-P", "--tmpfs", "/var/lib/postgresql/data", "-e", `POSTGRES_PASSWORD=${password}`,
    "-e", "POSTGRES_DB=garderobe", "-p", "127.0.0.1::5432", "postgres:16-alpine", "-c", "fsync=off",
  );
  const port = Number(docker("port", id, "5432/tcp").split("\n").find((l) => l.startsWith("127.0.0.1"))!.split(":").at(-1));
  const connection = { host: "127.0.0.1", port, database: "garderobe", user: "postgres", password };
  for (let attempt = 0; ; attempt++) {
    const probe = new pg.Client(connection);
    try {
      await probe.connect();
      await probe.end();
      break;
    } catch (error) {
      await probe.end().catch(() => {});
      if (attempt > 100) throw error;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
  return { connection, stop: () => docker("stop", "-t", "1", id) };
}

export default async function setup(project: TestProject) {
  const { connection, stop } = await startDatabase();
  const mediaRoot = mkdtempSync(path.join(os.tmpdir(), "garderobe-media-"));
  const secrets = { app: randomBytes(12).toString("hex"), auth: randomBytes(12).toString("hex") };
  await migrate({
    connection,
    roles: [
      { name: "garderobe_app", password: secrets.app, schema: "app" },
      { name: "garderobe_auth", password: secrets.auth, schema: "auth" },
    ],
    migrationsDir: path.resolve("db/migrations"),
    log: () => {},
  });
  project.provide("testEnv", {
    BETTER_AUTH_URL: "http://localhost:3000",
    BETTER_AUTH_SECRET: randomBytes(32).toString("hex"),
    SETUP_TOKEN: "test-setup-code",
    ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    MEDIA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
    MEDIA_ROOT: mediaRoot,
    DB_HOST: connection.host,
    DB_PORT: String(connection.port),
    DB_NAME: connection.database,
    DB_ADMIN_USER: connection.user,
    DB_ADMIN_PASSWORD: connection.password,
    DB_USER: "garderobe_app",
    DB_PASSWORD: secrets.app,
    AUTH_DB_USER: "garderobe_auth",
    AUTH_DB_PASSWORD: secrets.auth,
    DB_POOL_MAX: "4",
  });
  return () => {
    stop();
    rmSync(mediaRoot, { recursive: true, force: true });
  };
}
