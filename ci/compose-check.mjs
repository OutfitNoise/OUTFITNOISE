// Proves that docker-compose.yml and docker-compose.coolify.yml describe the same installation.
//   node ci/compose-check.mjs
// Both files are resolved by Docker Compose with throw-away values. Every secret gets its own value, so equal results also
// prove that both files read the right variable. Messages name field paths only, never values.
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { parseDocument } from "yaml";

const run = promisify(execFile);
export const STANDARD = "docker-compose.yml";
export const COOLIFY = "docker-compose.coolify.yml";

/** Variable in the standard file -> variable that Coolify fills. The names are fixed: a renamed one would lose existing data. */
export const CONTRACT = {
  BETTER_AUTH_URL: "SERVICE_URL_GARDEROBE_3000",
  BETTER_AUTH_SECRET: "SERVICE_PASSWORD_64_AUTHSECRET",
  SETUP_TOKEN: "SERVICE_PASSWORD_64_SETUP",
  ENCRYPTION_KEY: "SERVICE_REALBASE64_32_AIKEY",
  MEDIA_ENCRYPTION_KEY: "SERVICE_REALBASE64_32_MEDIAKEY",
  DB_PASSWORD: "SERVICE_PASSWORD_64_APPDB",
  AUTH_DB_PASSWORD: "SERVICE_PASSWORD_64_AUTHDB",
  POSTGRES_USER: "SERVICE_USER_POSTGRES",
  POSTGRES_PASSWORD: "SERVICE_PASSWORD_64_PGADMIN",
};
export const REQUIRED = ["GARDEROBE_IMAGE", ...Object.keys(CONTRACT)];
/** Same name and same default in both files. */
export const OPTIONAL = [
  "ENCRYPTION_KEY_VERSION", "ENCRYPTION_KEY_PREVIOUS", "MEDIA_ENCRYPTION_KEY_VERSION", "MEDIA_ENCRYPTION_KEY_PREVIOUS", "TZ", "AI_ALLOWED_PRIVATE_HOSTS", "SMTP_URL", "MAIL_FROM",
  "MEDIA_QUOTA_MB", "DEFAULT_AI_ENABLED", "DEFAULT_AI_BASE_URL", "DEFAULT_AI_API_KEY", "DEFAULT_AI_VISION_MODEL", "DEFAULT_AI_TEXT_MODEL",
];
const STANDARD_ONLY = ["GARDEROBE_BIND", "GARDEROBE_PORT"];
/** The only fields that may differ after both files are resolved. */
export const ALLOWED = ["name", "services.garderobe.environment.SERVICE_URL_GARDEROBE_3000", "services.garderobe.expose", "services.garderobe.ports"];

export function parse(text) {
  const doc = parseDocument(text, { uniqueKeys: true });
  if (doc.errors.length) throw new Error(`YAML: ${doc.errors.map((e) => `${e.code} in Zeile ${e.linePos?.[0].line}`).join(", ")}`);
  return doc.toJS();
}

const variables = (text) => new Set([...text.matchAll(/^(?!\s*#).*$/gm)].flatMap(([line]) => [...line.replaceAll("$$", "").matchAll(/\$\{?([A-Za-z_]\w*)/g)].map((m) => m[1])));
const missing = (wanted, found) => wanted.filter((name) => !found.has(name));

export function checkStandardSource(text) {
  const problems = [];
  const file = parse(text);
  const used = variables(text);
  for (const name of missing([...REQUIRED, ...OPTIONAL, ...STANDARD_ONLY], used)) problems.push(`${STANDARD}: ${name} fehlt`);
  for (const name of used) if (![...REQUIRED, ...OPTIONAL, ...STANDARD_ONLY].includes(name)) problems.push(`${STANDARD}: unerwartete Variable ${name}`);
  for (const [name, service] of Object.entries(file.services ?? {})) if ("exclude_from_hc" in service) problems.push(`${STANDARD}: services.${name}.exclude_from_hc gehört nur in die Coolify-Datei`);
  return problems;
}

export function checkCoolifySource(text) {
  const problems = [];
  const file = parse(text);
  const used = variables(text);
  const expected = ["GARDEROBE_IMAGE", ...Object.values(CONTRACT), ...OPTIONAL];
  for (const name of missing(expected, used)) problems.push(`${COOLIFY}: ${name} fehlt`);
  for (const name of used) if (!expected.includes(name)) problems.push(`${COOLIFY}: unerwartete Variable ${name}`);
  if (file.services?.garderobe?.environment?.SERVICE_URL_GARDEROBE_3000 !== "/") problems.push(`${COOLIFY}: services.garderobe.environment.SERVICE_URL_GARDEROBE_3000 muss "/" sein`);
  for (const [name, service] of Object.entries(file.services ?? {})) {
    if (name === "migrate" ? service.exclude_from_hc !== true : "exclude_from_hc" in service) problems.push(`${COOLIFY}: services.${name}.exclude_from_hc`);
    if ("ports" in service) problems.push(`${COOLIFY}: services.${name}.ports, der Zugang läuft über den Proxy von Coolify`);
  }
  if (JSON.stringify(file.services?.garderobe?.expose) !== '["3000"]') problems.push(`${COOLIFY}: services.garderobe.expose`);
  return problems;
}

/** Copy for plain Docker Compose: exactly the one checked Coolify extension goes. Anything else unknown makes Compose fail. */
export function normaliseCoolify(text) {
  const problems = checkCoolifySource(text);
  if (problems.length) throw new Error(problems.join("\n"));
  const parts = text.split(/^    exclude_from_hc: true\r?\n/m);
  if (parts.length !== 2) throw new Error(`${COOLIFY}: exclude_from_hc steht nicht genau einmal in der Datei`);
  return parts.join("");
}

/** A separate value for each secret, none of them real. */
export function testValues({ optional = false } = {}) {
  const values = {
    GARDEROBE_IMAGE: "registry.invalid/outfitnoise:test", BETTER_AUTH_URL: "https://test.invalid", POSTGRES_USER: `admin_${randomBytes(4).toString("hex")}`,
    ENCRYPTION_KEY: randomBytes(32).toString("base64"), MEDIA_ENCRYPTION_KEY: randomBytes(32).toString("base64"),
  };
  for (const name of ["BETTER_AUTH_SECRET", "SETUP_TOKEN", "DB_PASSWORD", "AUTH_DB_PASSWORD", "POSTGRES_PASSWORD"]) values[name] = randomBytes(32).toString("hex");
  if (optional) for (const name of OPTIONAL) values[name] = `${name.toLowerCase()}-${randomBytes(4).toString("hex")}`;
  return values;
}
export const forCoolify = (values) => Object.fromEntries(Object.entries(values).map(([name, value]) => [CONTRACT[name] ?? name, value]));

/** Resolves a file in an empty directory, without a real .env and without variables of this shell. */
export async function resolve(text, values) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "compose-check-"));
  try {
    writeFileSync(path.join(dir, "compose.yml"), text);
    writeFileSync(path.join(dir, "values.env"), Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
    const env = Object.fromEntries(["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "ProgramFiles", "ProgramData", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "DOCKER_CONFIG"].flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : [])));
    const { stdout } = await run("docker", ["compose", "-p", "compose-check", "--env-file", "values.env", "-f", "compose.yml", "config", "--format", "json"], { cwd: dir, env, maxBuffer: 1 << 24 });
    return JSON.parse(stdout);
  } catch (error) {
    // Compose names the variable or field. Lines are cut to that part, because a message may quote a value.
    const text = String(error.stderr ?? error.message);
    const names = [...text.matchAll(/required variable (\w+)/g)].map((m) => m[1]);
    const fields = [...text.matchAll(/(services\.[\w.-]+)/g)].map((m) => m[1]);
    throw new Error(`docker compose config abgelehnt${names.length ? `, Variable ${[...new Set(names)].join(", ")}` : ""}${fields.length ? `, Feld ${[...new Set(fields)].join(", ")}` : ""}`, { cause: names });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function differences(a, b, at = "") {
  if (Object.is(a, b)) return [];
  const plain = (v) => v !== null && typeof v === "object";
  if (!plain(a) || !plain(b) || Array.isArray(a) !== Array.isArray(b)) return [at];
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].sort().flatMap((key) => (ALLOWED.includes(at ? `${at}.${key}` : key) ? [] : differences(a[key], b[key], at ? `${at}.${key}` : key)));
}

/** Rules that hold for each file on its own, so that a mistake in both files is found as well. */
export function checkResolved(file, label) {
  const problems = [];
  const rule = (ok, field) => { if (!ok) problems.push(`${label}: ${field}`); };
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const { garderobe = {}, migrate = {}, postgresql = {} } = file.services ?? {};
  rule(same(Object.keys(file.services ?? {}).sort(), ["garderobe", "migrate", "postgresql"]), "services");
  rule(same(Object.keys(file.volumes ?? {}).sort(), ["garderobe-media", "postgresql-data"]), "volumes");
  rule(garderobe.image && garderobe.image === migrate.image, "services.migrate.image");
  rule(postgresql.image === "postgres:16-alpine", "services.postgresql.image");
  for (const [name, service] of Object.entries({ postgresql, migrate })) rule(!service.ports?.length && service.network_mode !== "host", `services.${name}.ports`);
  for (const [name, service] of Object.entries({ garderobe, migrate })) {
    rule(same(service.security_opt, ["no-new-privileges:true"]), `services.${name}.security_opt`);
    rule(same(service.cap_drop, ["ALL"]) && !service.cap_add && !service.privileged, `services.${name}.cap_drop`);
    rule(service.depends_on?.postgresql?.condition === "service_healthy", `services.${name}.depends_on.postgresql`);
  }
  rule(garderobe.depends_on?.migrate?.condition === "service_completed_successfully", "services.garderobe.depends_on.migrate");
  rule(same(migrate.entrypoint, ["node", "/app/scripts/migrate.mjs"]), "services.migrate.entrypoint");
  rule(migrate.restart === "no", "services.migrate.restart");
  rule(garderobe.volumes?.length === 1 && garderobe.volumes[0].source === "garderobe-media" && garderobe.volumes[0].target === "/data/media", "services.garderobe.volumes");
  rule(postgresql.volumes?.length === 1 && postgresql.volumes[0].source === "postgresql-data" && postgresql.volumes[0].target === "/var/lib/postgresql/data", "services.postgresql.volumes");
  rule(garderobe.healthcheck?.test?.length && !garderobe.healthcheck.disable, "services.garderobe.healthcheck");
  // The web container never learns the account that may change the schema.
  const admin = [postgresql.environment?.POSTGRES_USER, postgresql.environment?.POSTGRES_PASSWORD];
  for (const [name, value] of Object.entries(garderobe.environment ?? {})) rule(!admin.includes(value) && !/ADMIN|POSTGRES_/.test(name), `services.garderobe.environment.${name}`);
  return problems;
}

/** Names the app and the migration job insist on, read from their own code. */
export function checkEnvironmentNames(file, read = (name) => readFileSync(name, "utf8")) {
  const names = (source, call) => [...read(source).matchAll(new RegExp(`\\b${call}\\("([A-Z0-9_]+)"\\)`, "g"))].map((m) => m[1]);
  const lacking = (service, wanted) => [...new Set(wanted)].filter((name) => !(name in (file.services[service].environment ?? {}))).map((name) => `services.${service}.environment.${name} fehlt`);
  return [...lacking("garderobe", [...names("lib/env.ts", "required"), ...names("lib/env.ts", "keyring")]), ...lacking("migrate", names("scripts/migrate.mjs", "need"))];
}

export async function compare(standard, coolify) {
  const problems = [...checkStandardSource(standard), ...checkCoolifySource(coolify)];
  if (problems.length) return problems;
  const copy = normaliseCoolify(coolify);
  // Once with only the required values, so that defaults are compared, and once with every optional value set.
  for (const optional of [false, true]) {
    const values = testValues({ optional });
    const [a, b] = await Promise.all([resolve(standard, values), resolve(copy, forCoolify(values))]);
    problems.push(...differences(a, b).map((field) => `Unterschied: ${field}`), ...checkResolved(a, STANDARD), ...checkResolved(b, COOLIFY), ...checkEnvironmentNames(a));
    const [port] = a.services?.garderobe?.ports ?? [];
    if (a.services?.garderobe?.ports?.length !== 1 || port.host_ip !== "127.0.0.1" || port.published !== "3000" || port.target !== 3000) problems.push(`${STANDARD}: services.garderobe.ports`);
  }
  return [...new Set(problems)];
}

/** Each required value, missing and empty: Compose must refuse and name exactly this variable. */
export async function checkRequired(standard) {
  const cases = REQUIRED.flatMap((name) => ["fehlt", "leer"].map((kind) => ({ name, kind })));
  const results = [];
  for (let i = 0; i < cases.length; i += 5) {
    results.push(...await Promise.all(cases.slice(i, i + 5).map(async ({ name, kind }) => {
      const values = testValues();
      delete values[name];
      try { await resolve(standard, kind === "leer" ? { ...values, [name]: "" } : values); } catch (error) { return error.cause?.includes(name) ? null : `${STANDARD}: ${name} ${kind}, falscher Grund`; }
      return `${STANDARD}: ${name} ${kind}, wird trotzdem angenommen`;
    })));
  }
  return { count: cases.length, problems: results.filter(Boolean) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const [standard, coolify] = [STANDARD, COOLIFY].map((file) => readFileSync(file, "utf8"));
    const required = await checkRequired(standard);
    const problems = [...await compare(standard, coolify), ...required.problems];
    for (const problem of problems) console.error(problem);
    if (problems.length) process.exitCode = 1;
    else console.log(`Beide Compose-Dateien stimmen überein. ${required.count} fehlende oder leere Pflichtwerte werden abgelehnt.`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
