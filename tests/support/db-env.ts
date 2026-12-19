// Runs before every db test file, so lib/env.ts reads the throwaway database.
import { afterAll, inject } from "vitest";

Object.assign(process.env, inject("testEnv"));

afterAll(async () => {
  const { appPool, authPool } = await import("@/lib/db/pools");
  await Promise.all([appPool().end(), authPool().end()]);
});
