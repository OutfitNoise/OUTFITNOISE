// Both installation files and both setup scripts. Docker resolves every file; nothing starts.
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkRequired, compare, COOLIFY, CONTRACT, normaliseCoolify, STANDARD } from "@/ci/compose-check.mjs";

const standard = readFileSync(STANDARD, "utf8");
const coolify = readFileSync(COOLIFY, "utf8");
const change = (text: string, from: string | RegExp, to: string) => {
  const next = text.replace(from, to);
  if (next === text) throw new Error(`test fixture does not apply: ${from}`);
  return next;
};

describe("the two Compose files", () => {
  it("describe the same installation", async () => {
    expect(await compare(standard, coolify)).toEqual([]);
  });

  it("refuse every missing or empty required value of the standard file", async () => {
    const { count, problems } = await checkRequired(standard);
    expect(problems).toEqual([]);
    expect(count).toBe(20);
  });

  it.each([
    ["a wrong variable reference", (s: string) => change(s, 'DB_PASSWORD: "${DB_PASSWORD:?fehlt in .env}"', 'DB_PASSWORD: "${AUTH_DB_PASSWORD:?fehlt in .env}"'), "services.garderobe.environment.DB_PASSWORD"],
    ["a published database port", (s: string) => change(s, "  postgresql:\n    image: postgres:16-alpine\n", "  postgresql:\n    image: postgres:16-alpine\n    ports:\n      - \"127.0.0.1:5432:5432\"\n"), "services.postgresql.ports"],
    ["a looser dependency", (s: string) => change(s, "condition: service_completed_successfully", "condition: service_started"), "services.garderobe.depends_on.migrate.condition"],
    ["another database version", (s: string) => change(s, "image: postgres:16-alpine", "image: postgres:17-alpine"), "services.postgresql.image"],
    ["a dropped security option", (s: string) => change(s, "    cap_drop:\n      - ALL\n    healthcheck:\n      test:", "    healthcheck:\n      test:"), "services.garderobe.cap_drop"],
    ["a renamed volume", (s: string) => change(s.replace("garderobe-media:/data/media", "media:/data/media"), /garderobe-media:\n$/, "media:\n"), "volumes"],
    ["another default", (s: string) => change(s, "${MEDIA_QUOTA_MB:-2048}", "${MEDIA_QUOTA_MB:-4096}"), "services.garderobe.environment.MEDIA_QUOTA_MB"],
  ])("find %s in the standard file", async (_, inject, field) => {
    const problems = await compare(inject(standard), coolify);
    expect(problems.join("\n")).toContain(field);
  });

  it("finds a Coolify file whose secret reaches the wrong service", async () => {
    const problems = await compare(standard, change(coolify, 'DB_ADMIN_PASSWORD: "${SERVICE_PASSWORD_64_PGADMIN}"', 'DB_ADMIN_PASSWORD: "${SERVICE_PASSWORD_64_APPDB}"'));
    expect(problems).toContain("Unterschied: services.migrate.environment.DB_ADMIN_PASSWORD");
  });

  it("keeps the health check exception of Coolify on the migration job only", async () => {
    expect(await compare(standard, change(coolify, "  postgresql:\n    image:", "  postgresql:\n    exclude_from_hc: true\n    image:"))).toContain(`${COOLIFY}: services.postgresql.exclude_from_hc`);
    expect(() => normaliseCoolify(change(coolify, "    exclude_from_hc: true\n", ""))).toThrow(/exclude_from_hc/);
    expect(await compare(change(standard, "    restart: \"no\"\n", "    restart: \"no\"\n    exclude_from_hc: true\n"), coolify)).toContain(`${STANDARD}: services.migrate.exclude_from_hc gehört nur in die Coolify-Datei`);
  });

  it("finds a Coolify variable in the standard file and an unknown one in the Coolify file", async () => {
    expect(await compare(change(standard, "${SETUP_TOKEN:?fehlt in .env}", "${SERVICE_PASSWORD_64_SETUP}"), coolify)).toContain(`${STANDARD}: unerwartete Variable SERVICE_PASSWORD_64_SETUP`);
    expect(await compare(standard, change(coolify, "${SERVICE_PASSWORD_64_SETUP}", "${SERVICE_PASSWORD_SETUP}"))).toContain(`${COOLIFY}: unerwartete Variable SERVICE_PASSWORD_SETUP`);
  });

  it("names fields, never values", async () => {
    const problems = await compare(change(standard, "${MEDIA_QUOTA_MB:-2048}", "${MEDIA_QUOTA_MB:-secret-value-4711}"), coolify);
    expect(problems.join("\n")).not.toContain("secret-value-4711");
  });

  it("keep the variable names of existing installations", () => {
    expect(Object.entries(CONTRACT)).toMatchSnapshot();
  });
});

// Each setup script runs in an empty directory. The test never prints the content of a written file.
const isWindows = process.platform === "win32";
const powershell = ["pwsh", "powershell.exe"].find((exe) => spawnSync(exe, ["-NoProfile", "-Command", "exit 0"]).status === 0);
const scripts = [
  { name: "setup.sh", run: (dir: string, ...args: string[]) => spawnSync("sh", ["scripts/setup.sh", ...args, "--dir", dir], { encoding: "utf8", env: { ...process.env, COMPOSE_PROJECT_NAME: "outfitnoise-setup-test" } }), image: "--image" },
  ...(powershell ? [{ name: "setup.ps1", run: (dir: string, ...args: string[]) => spawnSync(powershell, ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/setup.ps1", ...args, "-Dir", dir], { encoding: "utf8", env: { ...process.env, COMPOSE_PROJECT_NAME: "outfitnoise-setup-test" } }), image: "-Image" }] : []),
];
const values = (file: string) => Object.fromEntries(readFileSync(file, "utf8").split("\n").filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]));
const empty = () => mkdtempSync(path.join(os.tmpdir(), "setup-test-"));

describe.each(scripts)("$name", ({ name, run, image }) => {
  it("writes independent random values in the right format, which Compose accepts", async () => {
    const dir = empty();
    const first = run(dir, image, "ghcr.io/test/outfitnoise:1.0.0");
    expect(first.status, first.stderr).toBe(0);
    const env = values(path.join(dir, ".env"));
    for (const name of ["BETTER_AUTH_SECRET", "SETUP_TOKEN", "DB_PASSWORD", "AUTH_DB_PASSWORD", "POSTGRES_PASSWORD"]) expect(env[name], name).toMatch(/^[0-9a-f]{64}$/);
    for (const name of ["ENCRYPTION_KEY", "MEDIA_ENCRYPTION_KEY"]) expect(Buffer.from(env[name], "base64")).toHaveLength(32);
    const secrets = Object.entries(env).filter(([k]) => !/IMAGE|URL|BIND|PORT|POSTGRES_USER/.test(k)).map(([, v]) => v);
    expect(new Set(secrets).size).toBe(secrets.length);
    expect(env).toMatchObject({ GARDEROBE_IMAGE: "ghcr.io/test/outfitnoise:1.0.0", BETTER_AUTH_URL: "http://localhost:3000", GARDEROBE_BIND: "127.0.0.1" });
    for (const value of secrets) expect(first.stdout + first.stderr).not.toContain(value);
    // setup.sh is for Linux and macOS; on Windows the ACL of setup.ps1 counts.
    if (!isWindows) expect(statSync(path.join(dir, ".env")).mode & 0o077).toBe(0);
    else if (name === "setup.ps1") {
      const rights = execFileSync("icacls", [path.join(dir, ".env")], { encoding: "utf8" }).replace(path.join(dir, ".env"), "");
      expect(rights).not.toMatch(/\(I\)|Users|Benutzer|Everyone|Jeder|Authenticated|Authentifiziert/);
    }
    // The written file works with the standard Compose file.
    writeFileSync(path.join(dir, "docker-compose.yml"), readFileSync(STANDARD));
    expect(spawnSync("docker", ["compose", "-p", "setup-test", "config", "--quiet"], { cwd: dir }).status).toBe(0);
  });

  it("changes nothing on a second run, also with other arguments", () => {
    const dir = empty();
    run(dir, image, "ghcr.io/test/outfitnoise:1.0.0");
    const before = readFileSync(path.join(dir, ".env"));
    const again = run(dir, image, "ghcr.io/other/image:2");
    expect(again.status).toBe(0);
    expect(readFileSync(path.join(dir, ".env")).equals(before)).toBe(true);
  });

  it("stops at an incomplete existing file, names the gap and generates no key", () => {
    const dir = empty();
    writeFileSync(path.join(dir, ".env"), "GARDEROBE_IMAGE=x\nBETTER_AUTH_URL=https://a.example\nENCRYPTION_KEY=\n");
    const before = readFileSync(path.join(dir, ".env"));
    const result = run(dir);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/unvollständig.*ENCRYPTION_KEY/s);
    expect(result.stderr).toMatch(/Wiederherstellen/);
    expect(readFileSync(path.join(dir, ".env")).equals(before)).toBe(true);
  });

  it("refuses without an image and leaves no file", () => {
    const dir = empty();
    expect(run(dir).status).not.toBe(0);
    expect(readFileSync.bind(null, path.join(dir, ".env"))).toThrow();
  });

  it.skipIf(isWindows)("leaves no partial file when the directory cannot be written (nur Linux und macOS)", () => {
    const dir = empty();
    mkdirSync(path.join(dir, "locked"));
    chmodSync(path.join(dir, "locked"), 0o500);
    const result = run(path.join(dir, "locked"), image, "ghcr.io/test/outfitnoise:1.0.0");
    expect(result.status).not.toBe(0);
    expect(spawnSync("ls", ["-A", path.join(dir, "locked")], { encoding: "utf8" }).stdout).toBe("");
  });
});

it("has a PowerShell for setup.ps1 where the pipeline runs", () => {
  expect(powershell, "pwsh or powershell.exe").toBeTruthy();
});
