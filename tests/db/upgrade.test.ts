// An installation of the oldest supported schema, with data, upgrades to the current schema: same structure as a new installation, all data still there.
import { cpSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { migrate } from "../../scripts/migrate.mjs";
import { startDatabase } from "../support/test-database";

const { from } = JSON.parse(readFileSync("ci/upgrade-baseline.json", "utf8")) as { from: string };
const all = readdirSync("db/migrations").filter((f) => f.endsWith(".sql")).sort();
const roles = (app: string, auth: string) => [{ name: "garderobe_app", password: app, schema: "app" }, { name: "garderobe_auth", password: auth, schema: "auth" }];
const A = "upgrade-user-a", B = "upgrade-user-b";

/** Everything that defines the schema, in a stable order. */
const STRUCTURE = `
  SELECT 'column ' || table_schema || '.' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default, '') FROM information_schema.columns WHERE table_schema IN ('app', 'auth')
  UNION ALL SELECT 'constraint ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) || ' ' || convalidated FROM pg_constraint WHERE connamespace IN ('app'::regnamespace, 'auth'::regnamespace)
  UNION ALL SELECT 'index ' || indexdef FROM pg_indexes WHERE schemaname IN ('app', 'auth')
  UNION ALL SELECT 'policy ' || schemaname || '.' || tablename || ' ' || policyname || ' ' || cmd || ' ' || coalesce(qual, '') || ' ' || coalesce(with_check, '') FROM pg_policies WHERE schemaname IN ('app', 'auth')
  UNION ALL SELECT 'rls ' || oid::regclass || ' ' || relrowsecurity || ' ' || relforcerowsecurity FROM pg_class WHERE relnamespace IN ('app'::regnamespace, 'auth'::regnamespace) AND relkind = 'r'
  UNION ALL SELECT 'trigger ' || tgrelid::regclass || ' ' || tgname || ' ' || pg_get_triggerdef(oid) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid::regclass::text ~ '^(app|auth)\\.'
  UNION ALL SELECT 'function ' || p.oid::regprocedure || ' ' || md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE pronamespace IN ('app'::regnamespace, 'auth'::regnamespace)
  UNION ALL SELECT 'grant ' || grantee || ' ' || table_schema || '.' || table_name || ' ' || privilege_type FROM information_schema.role_table_grants WHERE table_schema IN ('app', 'auth') AND grantee LIKE 'garderobe%'
  ORDER BY 1`;

let upgraded: Awaited<ReturnType<typeof startDatabase>>;
let fresh: Awaited<ReturnType<typeof startDatabase>>;
const query = async (connection: pg.ClientConfig, text: string, values: unknown[] = []) => {
  const client = new pg.Client(connection);
  await client.connect();
  try { return (await client.query(text, values)).rows; } finally { await client.end(); }
};

beforeAll(async () => {
  [upgraded, fresh] = await Promise.all([startDatabase(), startDatabase()]);
  const old = mkdtempSync(path.join(os.tmpdir(), "migrations-"));
  expect(all).toContain(`${from}.sql`);
  for (const file of all.filter((f) => f <= `${from}.sql`)) cpSync(`db/migrations/${file}`, path.join(old, file));
  await migrate({ connection: upgraded.connection, roles: roles("app-old", "auth-old"), migrationsDir: old, log: () => {} });
  // Data as the old version wrote it: two people, garments, a photo, an outfit that was worn.
  await query(upgraded.connection, `
    INSERT INTO auth."user" (id, name, email, role) VALUES ('${A}', 'A', 'a@upgrade.test', 'operator'), ('${B}', 'B', 'b@upgrade.test', 'member');
    INSERT INTO auth.account (id, "accountId", "providerId", "userId", password) VALUES ('acc-a', '${A}', 'credential', '${A}', 'hash');
    UPDATE auth.setup_state SET consumed_at = now();
    INSERT INTO app.profiles (user_id, display_name, favorite_colors, never_terms) VALUES ('${A}', 'A', '{blau}', '{Neon}'), ('${B}', 'B', '{}', '{}');
    INSERT INTO app.items (id, user_id, name, category, layer, color_name, color_hex, warmth, seasons, provenance, crop)
      VALUES ('00000000-0000-4000-8000-0000000000a1', '${A}', 'Pullover', 'top', 'mid', 'Blau', '#1f2c4c', 3, '{herbst}', '{"color": "manual"}', '{"x": 0.1, "y": 0.1, "width": 0.8, "height": 0.8}'),
             ('00000000-0000-4000-8000-0000000000a2', '${A}', 'Hose', 'pants', NULL, 'Schwarz', '#111111', 2, '{}', '{}', NULL),
             ('00000000-0000-4000-8000-0000000000b1', '${B}', 'Rock', 'skirt', NULL, NULL, NULL, NULL, '{}', '{}', NULL);
    INSERT INTO app.media (id, user_id, item_id) VALUES ('00000000-0000-4000-8000-0000000000c1', '${A}', '00000000-0000-4000-8000-0000000000a1');
    INSERT INTO app.media_variants (user_id, media_id, variant, file_name, mime, bytes, width, height, key_version)
      VALUES ('${A}', '00000000-0000-4000-8000-0000000000c1', 'card', '0123456789abcdef0123456789abcdef.bin', 'image/webp', 1234, 600, 800, 1);
    INSERT INTO app.outfits (id, user_id, combo_key, source, saved) VALUES ('00000000-0000-4000-8000-0000000000d1', '${A}', 'a1+a2', 'suggestion', true);
    INSERT INTO app.outfit_items (user_id, outfit_id, item_id, slot) VALUES ('${A}', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a1', 'mid'), ('${A}', '00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a2', 'bottom');
    INSERT INTO app.wear_log (user_id, outfit_id, worn_on) VALUES ('${A}', '00000000-0000-4000-8000-0000000000d1', '2026-12-01');
    INSERT INTO app.day_plans (user_id, day, occasion, current_look) VALUES ('${A}', '2026-12-02', 'client', '{00000000-0000-4000-8000-0000000000a1}');`);
  // The update: new role passwords, as after a new deployment, and every migration.
  await migrate({ connection: upgraded.connection, roles: roles("app-new", "auth-new"), migrationsDir: path.resolve("db/migrations"), log: () => {} });
  await migrate({ connection: fresh.connection, roles: roles("app-new", "auth-new"), migrationsDir: path.resolve("db/migrations"), log: () => {} });
}, 120_000);
afterAll(() => { upgraded?.stop(); fresh?.stop(); });

describe(`upgrade from ${from}`, () => {
  it("has applied every migration", async () => {
    const rows = await query(upgraded.connection, "SELECT version FROM app.schema_migrations ORDER BY 1");
    expect(rows.map((r) => `${r.version}.sql`)).toEqual(all);
  });

  it("ends with exactly the structure of a new installation", async () => {
    const [a, b] = await Promise.all([query(upgraded.connection, STRUCTURE), query(fresh.connection, STRUCTURE)]);
    const lines = (rows: Record<string, string>[]) => rows.map((r) => Object.values(r)[0]);
    expect(lines(a).length).toBeGreaterThan(100);
    expect(lines(a)).toEqual(lines(b));
  });

  it("keeps every old row and every valid constraint", async () => {
    const [counts] = await query(upgraded.connection, `SELECT (SELECT count(*) FROM auth."user")::int AS users, (SELECT count(*) FROM app.items)::int AS items,
      (SELECT count(*) FROM app.media_variants)::int AS variants, (SELECT count(*) FROM app.outfit_items)::int AS pieces, (SELECT count(*) FROM app.wear_log)::int AS worn`);
    expect(counts).toEqual({ users: 2, items: 3, variants: 1, pieces: 2, worn: 1 });
    // A day keeps the occasion the person had chosen, and nobody gets a usual week they did not set.
    expect(await query(upgraded.connection, "SELECT occasion, current_look, planned_look FROM app.day_plans")).toEqual([{ occasion: "client", current_look: ["00000000-0000-4000-8000-0000000000a1"], planned_look: null }]);
    expect(await query(upgraded.connection, "SELECT DISTINCT week_occasions FROM app.profiles")).toEqual([{ week_occasions: [] }]);
    expect(await query(upgraded.connection, "SELECT conname FROM pg_constraint WHERE NOT convalidated")).toEqual([]);
  });

  it("lets the app role read the old rows of one person only, with the new password", async () => {
    const asApp = { ...upgraded.connection, user: "garderobe_app", password: "app-new" };
    const client = new pg.Client(asApp);
    await client.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.user_id', $1, true)", [A]);
      const rows = (await client.query("SELECT name, color_hex FROM app.items ORDER BY name")).rows;
      expect(rows.map((r) => r.name)).toEqual(["Hose", "Pullover"]);
      await client.query("COMMIT");
    } finally { await client.end(); }
    await expect(query({ ...upgraded.connection, user: "garderobe_app", password: "app-old" }, "SELECT 1")).rejects.toThrow(/password/);
  });

  it("can run the migration again without a change", async () => {
    const before = await query(upgraded.connection, "SELECT version, checksum, applied_at FROM app.schema_migrations ORDER BY 1");
    await migrate({ connection: upgraded.connection, roles: roles("app-new", "auth-new"), migrationsDir: path.resolve("db/migrations"), log: () => {} });
    expect(await query(upgraded.connection, "SELECT version, checksum, applied_at FROM app.schema_migrations ORDER BY 1")).toEqual(before);
  });
});
