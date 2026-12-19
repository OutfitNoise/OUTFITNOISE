// One-shot setup job: roles, schemas, migrations. Safe to run repeatedly.
// Runs with the PostgreSQL admin account, which the web container never receives.
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const LOCK_KEY = 728_140_991;
const OWNER = "garderobe_owner";

function need(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

// PostgreSQL accepts a precomputed verifier, so no plain password is ever part of a statement.
function scramVerifier(password) {
  const iterations = 4096;
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password.normalize("NFKC"), salt, iterations, 32, "sha256");
  const hmac = (key, text) => createHmac("sha256", key).update(text).digest();
  const storedKey = createHash("sha256").update(hmac(salted, "Client Key")).digest("base64");
  const serverKey = hmac(salted, "Server Key").toString("base64");
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey}:${serverKey}`;
}

async function execFormat(client, template, ...args) {
  const placeholders = args.map((_, i) => `$${i + 2}::text`).join(", ");
  const { rows } = await client.query(`SELECT format($1, ${placeholders}) AS sql`, [template, ...args]);
  await client.query(rows[0].sql);
}

async function ensureRoles(client, database, runtimeRoles) {
  const { rows } = await client.query("SELECT rolname FROM pg_roles WHERE rolname = ANY($1)", [
    [OWNER, ...runtimeRoles.map((r) => r.name)],
  ]);
  const existing = new Set(rows.map((r) => r.rolname));
  if (!existing.has(OWNER)) await execFormat(client, "CREATE ROLE %I", OWNER);
  await execFormat(
    client,
    "ALTER ROLE %I NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS",
    OWNER,
  );
  for (const role of runtimeRoles) {
    if (!existing.has(role.name)) await execFormat(client, "CREATE ROLE %I", role.name);
    await execFormat(
      client,
      "ALTER ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD %L",
      role.name,
      scramVerifier(role.password),
    );
    await execFormat(client, "ALTER ROLE %I IN DATABASE %I SET search_path = %I", role.name, database, role.schema);
    await execFormat(client, "GRANT CONNECT ON DATABASE %I TO %I", database, role.name);
  }
  await execFormat(client, "REVOKE ALL ON DATABASE %I FROM PUBLIC", database);
  await client.query("REVOKE ALL ON SCHEMA public FROM PUBLIC");
}

export async function migrate({ connection, roles, migrationsDir, log = console.log }) {
  const client = new pg.Client(connection);
  await client.connect();
  try {
    await client.query("SELECT pg_advisory_lock($1)", [LOCK_KEY]);
    await client.query("SET log_statement = 'none'; SET log_min_error_statement = 'panic'");
    await ensureRoles(client, connection.database, roles);
    for (const schema of ["auth", "app"]) {
      await execFormat(client, "CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION %I", schema, OWNER);
    }
    await client.query(`SET ROLE ${OWNER}`);
    await client.query(`CREATE TABLE IF NOT EXISTS app.schema_migrations (
      version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);

    const done = new Map(
      (await client.query("SELECT version, checksum FROM app.schema_migrations")).rows.map((r) => [r.version, r.checksum]),
    );
    const files = (await readdir(migrationsDir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
    if (files.length === 0) throw new Error("No migration files found");
    for (const file of files) {
      const version = file.replace(/\.sql$/, "");
      const sql = (await readFile(path.join(migrationsDir, file), "utf8")).replace(/\r\n/g, "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      if (done.has(version)) {
        if (done.get(version) !== checksum) throw new Error(`Migration ${version} was changed after it was applied`);
        continue;
      }
      await client.query("BEGIN");
      try {
        await client.query(sql);
        await client.query("INSERT INTO app.schema_migrations (version, checksum) VALUES ($1, $2)", [version, checksum]);
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK");
        throw new Error(`Migration ${version} failed: ${error.message}`);
      }
      log(`applied ${version}`);
    }
    log("schema is up to date");
  } finally {
    await client.end();
  }
}

function configFromEnv() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return {
    connection: {
      host: need("DB_HOST"),
      port: Number(need("DB_PORT")),
      database: need("DB_NAME"),
      user: need("DB_ADMIN_USER"),
      password: need("DB_ADMIN_PASSWORD"),
    },
    roles: [
      { name: need("DB_USER"), password: need("DB_PASSWORD"), schema: "app" },
      { name: need("AUTH_DB_USER"), password: need("AUTH_DB_PASSWORD"), schema: "auth" },
    ],
    migrationsDir: process.env.MIGRATIONS_DIR ?? path.join(here, "..", "db", "migrations"),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await migrate(configFromEnv());
  } catch (error) {
    console.error(`migrate: ${error.message}`);
    process.exit(1);
  }
}
