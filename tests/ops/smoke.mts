// Smoke test of the finished image with both installations, as their own Compose projects:  GARDEROBE_IMAGE=<tag> pnpm test:smoke
//   standard  docker-compose.yml with an .env from scripts/setup.sh: migration, readiness, assets, first account, sign-in, photo,
//             new containers on the same volumes, clean shutdown
//   coolify   normalised copy of docker-compose.coolify.yml without a published port: checks from inside the Compose network
//   broken    a failing migration keeps a fresh app from starting
// Only the three projects of this test are created and removed.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { chromium } from "@playwright/test";
import { COOLIFY, normaliseCoolify, STANDARD } from "../../ci/compose-check.mjs";
import { createWardrobe } from "../../demo/wardrobe";
import { renderPhoto } from "../../demo/render";

const image = process.env.GARDEROBE_IMAGE;
if (!image) throw new Error("GARDEROBE_IMAGE fehlt");
const PORT = 3340;
const root = path.resolve(".data/smoke");
const results: string[] = [];
const step = async (name: string, work: () => Promise<void> | void) => { await work(); results.push(name); console.log("ok  ", name); };

function project(name: string, files: Record<string, string>) {
  const dir = path.join(root, name);
  const id = `outfitnoise-smoke-${name}`;
  const compose = (...args: string[]) => spawnSync("docker", ["compose", "-p", id, ...args], { cwd: dir, encoding: "utf8", maxBuffer: 1 << 26, env: { ...process.env, COMPOSE_PROJECT_NAME: id } });
  const must = (...args: string[]) => {
    const run = compose(...args);
    if (run.status !== 0) throw new Error(`docker compose ${args.join(" ")} schlug fehl:\n${run.stderr.slice(-2000)}`);
    return run.stdout;
  };
  return {
    dir, id, compose, must,
    prepare() {
      compose("down", "-v", "--remove-orphans");
      rmSync(dir, { recursive: true, force: true });
      mkdirSync(dir, { recursive: true });
      for (const [file, text] of Object.entries(files)) writeFileSync(path.join(dir, file), text, { mode: 0o600 });
    },
    env: () => Object.fromEntries(readFileSync(path.join(dir, ".env"), "utf8").split("\n").filter((l) => /^[A-Z_0-9]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1)])),
    exitCode: (service: string) => Number(execFileSync("docker", ["inspect", must("ps", "-aq", service).trim(), "--format", "{{.State.ExitCode}}"], { encoding: "utf8" }).trim()),
    state: (service: string) => { const id = must("ps", "-aq", service).trim(); return id ? execFileSync("docker", ["inspect", id, "--format", "{{.State.Status}}"], { encoding: "utf8" }).trim() : "missing"; },
    down: () => compose("down", "-v", "--remove-orphans"),
  };
}
/** No secret of the .env may show up in any log of the project. */
function noSecretsInLogs(p: ReturnType<typeof project>, values: Record<string, string>) {
  const logs = p.compose("logs", "--no-color").stdout;
  for (const [name, value] of Object.entries(values)) if (/PASSWORD|SECRET|TOKEN|KEY|PGADMIN|APPDB|AUTHDB|SETUP/.test(name) && value.length > 8) assert.ok(!logs.includes(value), `${name} steht im Log`);
}
/** Ports that a service really publishes on the host. */
const published = (p: ReturnType<typeof project>, service = "") => p.must("ps", "--format", "{{range .Publishers}}{{.PublishedPort}} {{end}}", ...(service ? [service] : [])).split(/\s+/).filter((port) => port && port !== "0");
const inside = (p: ReturnType<typeof project>, script: string) => p.must("exec", "-T", "garderobe", "node", "-e", script).trim();

const standard = project("standard", { "docker-compose.yml": readFileSync(STANDARD, "utf8") });
const coolify = project("coolify", { "docker-compose.yml": normaliseCoolify(readFileSync(COOLIFY, "utf8")) });
const broken = project("broken", {
  "docker-compose.yml": readFileSync(STANDARD, "utf8"),
  "0099_broken.sql": "CREATE TABLE app.half_done (id int);\nSELECT no_such_function();\n",
  "docker-compose.override.yml": "services:\n  migrate:\n    volumes:\n      - ./0099_broken.sql:/app/db/migrations/0099_broken.sql:ro\n",
});
const setup = (p: ReturnType<typeof project>, port: number) => {
  const run = spawnSync("sh", ["scripts/setup.sh", "--image", image, "--port", String(port), "--dir", p.dir], { encoding: "utf8", env: { ...process.env, COMPOSE_PROJECT_NAME: p.id } });
  assert.equal(run.status, 0, run.stderr);
};

const browser = await chromium.launch();
try {
  await step("standard: setup writes .env, migration finishes, app becomes healthy", () => {
    standard.prepare();
    setup(standard, PORT);
    standard.must("up", "-d", "--wait");
    assert.equal(standard.exitCode("migrate"), 0);
    assert.equal(standard.state("postgresql"), "running");
    assert.deepEqual(published(standard, "postgresql"), []);
    assert.deepEqual(published(standard, "garderobe"), [String(PORT)]);
  });
  const url = `http://localhost:${PORT}`;
  await step("standard: health, pages, static files and service worker answer", async () => {
    assert.deepEqual(await (await fetch(`${url}/api/health`)).json(), { ok: true });
    const page = await (await fetch(`${url}/anmelden`, { redirect: "manual" })).text();
    const script = page.match(/\/_next\/static\/[^"']+\.js/)?.[0];
    assert.ok(script, "no script file in the page");
    const asset = await fetch(`${url}${script}`);
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get("content-type") ?? "", /javascript/);
    for (const file of ["/sw.js", "/manifest.webmanifest", "/icons/icon-192.png", "/offline.html"]) assert.equal((await fetch(`${url}${file}`)).status, 200, file);
  });
  const who = { email: "smoke@garderobe.test", password: "correct horse battery" };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-DE" });
  const page = await context.newPage();
  page.setDefaultTimeout(20_000);
  let photo = "";
  const photoHash = async () => { const answer = await page.request.get(`${url}/api/media/${photo}?variant=card`); assert.equal(answer.status(), 200); return createHash("sha256").update(await answer.body()).digest("hex"); };
  let hash = "";
  await step("standard: first account with the setup code, sign-in and an encrypted photo", async () => {
    mkdirSync(root, { recursive: true });
    writeFileSync(path.join(root, "photo.jpg"), await renderPhoto(createWardrobe(20, 3).find((g) => g.category === "shoes")!));
    await page.goto(url);
    await page.getByLabel("Einrichtungscode").fill(standard.env().SETUP_TOKEN);
    await page.getByLabel("Wie sollen wir dich nennen?").fill("Smoke");
    await page.getByLabel("E-Mail").fill(who.email);
    await page.getByLabel(/^Passwort/).fill(who.password);
    await page.getByRole("button", { name: "Konto anlegen" }).click();
    await page.getByRole("link", { name: "Weiter" }).click();
    await page.getByRole("button", { name: "Original behalten" }).click();
    await page.getByRole("link", { name: "Später einrichten" }).click();
    await page.getByRole("button", { name: "Später", exact: true }).click();
    await page.getByTestId("photos").setInputFiles(path.join(root, "photo.jpg"));
    await page.locator("label").filter({ hasText: /^Schuhe$/ }).first().click();
    await page.getByText("Für einen vollständigen Look fehlt heute").waitFor();
    photo = standard.must("exec", "-T", "postgresql", "sh", "-c", 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT id FROM app.media LIMIT 1"').trim();
    hash = await photoHash();
    const files = standard.must("exec", "-T", "garderobe", "sh", "-c", "find /data/media -type f -name '*.bin' | head -1 | xargs head -c 4096").length;
    assert.ok(files > 0, "no encrypted file in the volume");
  });
  await step("standard: new containers on the same volumes keep account, session and photo", async () => {
    const before = standard.must("ps", "-q", "garderobe").trim();
    standard.must("up", "-d", "--wait", "--force-recreate");
    assert.notEqual(standard.must("ps", "-q", "garderobe").trim(), before);
    assert.equal(await photoHash(), hash);
    await context.clearCookies();
    await page.goto(`${url}/anmelden`);
    await page.getByLabel("E-Mail").fill(who.email);
    await page.getByLabel("Passwort", { exact: true }).fill(who.password);
    await page.getByRole("button", { name: "Anmelden" }).click();
    await page.waitForURL((u) => !u.pathname.startsWith("/anmelden"));
    assert.equal(await photoHash(), hash);
  });
  await step("standard: a second setup run changes nothing", () => {
    const before = readFileSync(path.join(standard.dir, ".env"));
    setup(standard, PORT + 1);
    assert.ok(readFileSync(path.join(standard.dir, ".env")).equals(before));
  });
  await step("standard: the app stops cleanly and no secret is in a log", () => {
    noSecretsInLogs(standard, standard.env());
    const started = Date.now();
    standard.must("stop", "-t", "20", "garderobe");
    assert.ok(Date.now() - started < 15_000, "Herunterfahren dauerte zu lange");
    assert.notEqual(standard.exitCode("garderobe"), 137, "die App wurde hart beendet");
  });
  standard.down();

  await step("coolify copy: same image, migration and health without a published port", () => {
    coolify.prepare();
    const secret = () => randomBytes(32).toString("hex");
    const values = {
      GARDEROBE_IMAGE: image, SERVICE_URL_GARDEROBE_3000: "https://smoke.invalid", SERVICE_USER_POSTGRES: `admin_${randomBytes(4).toString("hex")}`, SERVICE_PASSWORD_64_PGADMIN: secret(),
      SERVICE_PASSWORD_64_APPDB: secret(), SERVICE_PASSWORD_64_AUTHDB: secret(), SERVICE_PASSWORD_64_AUTHSECRET: secret(), SERVICE_PASSWORD_64_SETUP: secret(),
      SERVICE_REALBASE64_32_AIKEY: randomBytes(32).toString("base64"), SERVICE_REALBASE64_32_MEDIAKEY: randomBytes(32).toString("base64"),
    };
    writeFileSync(path.join(coolify.dir, ".env"), Object.entries(values).map(([k, v]) => `${k}=${v}`).join("\n") + "\n", { mode: 0o600 });
    coolify.must("up", "-d", "--wait");
    assert.equal(coolify.exitCode("migrate"), 0);
    assert.deepEqual(published(coolify), [], "die Coolify-Variante veröffentlicht einen Port");
    assert.equal(inside(coolify, "fetch('http://127.0.0.1:3000/api/health').then(async r=>console.log(r.status, await r.text()))"), '200 {"ok":true}');
    assert.equal(inside(coolify, "fetch('http://127.0.0.1:3000/manifest.webmanifest').then(r=>console.log(r.status))"), "200");
    noSecretsInLogs(coolify, values);
  });
  coolify.down();

  await step("broken migration: the job fails, rolls back and the fresh app never starts", () => {
    broken.prepare();
    setup(broken, PORT + 2);
    const up = broken.compose("up", "-d", "--wait");
    assert.notEqual(up.status, 0);
    assert.notEqual(broken.exitCode("migrate"), 0);
    assert.notEqual(broken.state("garderobe"), "running");
    assert.equal(broken.must("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT count(*) FROM pg_tables WHERE tablename = 'half_done'"`).trim(), "0");
    noSecretsInLogs(broken, broken.env());
  });
  console.log(`\n${results.length} steps passed`);
} finally {
  await browser.close();
  if (!process.env.KEEP_STACK) for (const p of [standard, coolify, broken]) p.down();
}
