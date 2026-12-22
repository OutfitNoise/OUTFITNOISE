import "server-only";
import pg from "pg";
import { env } from "@/lib/env";

// DATE stays a plain "YYYY-MM-DD" string; a JS Date would shift it across time zones.
pg.types.setTypeParser(pg.types.builtins.DATE, (value) => value);

// Survives hot reloads in development.
const store = globalThis as unknown as { garderobePools?: { app: pg.Pool; auth: pg.Pool } };

function pools() {
  if (!store.garderobePools) {
    const { db, appDb, authDb, poolMax } = env();
    const base = { ...db, max: poolMax, connectionTimeoutMillis: 5_000, idleTimeoutMillis: 30_000 };
    const make = (credentials: { user: string; password: string }, schema: string) => {
      const pool = new pg.Pool({ ...base, ...credentials, options: `-c search_path=${schema}` });
      pool.on("error", (error) => console.error("db pool error", (error as { code?: string }).code ?? "unknown"));
      // The pool only listens to idle connections. One that breaks in use already fails its query; without this it also ends the process.
      pool.on("connect", (client) => client.on("error", () => {}));
      return pool;
    };
    store.garderobePools = { app: make(appDb, "app"), auth: make(authDb, "auth") };
  }
  return store.garderobePools;
}

export const appPool = () => pools().app;
export const authPool = () => pools().auth;
