// Operations drill on throw-away stacks made from docker-compose.coolify.yml:  pnpm test:ops
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { chromium, type Page } from "@playwright/test";
import { createWardrobe } from "../../demo/wardrobe";
import { renderPhoto } from "../../demo/render";
import { stack, type Stack } from "../../ops/stack.mjs";
import { startMockProvider } from "../support/mock-provider";

const who = { email: "drill@garderobe.test", password: "correct horse battery" };
const dir = ".data/drill";
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/photo.jpg`, await renderPhoto(createWardrobe(60, 7).find((g) => g.category === "shoes")!));

const results: string[] = [];
const step = async (name: string, work: () => Promise<void>) => { await work(); results.push(name); console.log("ok  ", name); };
const sql = (s: Stack, query: string) => s.compose("exec", "-T", "postgresql", "sh", "-c", `psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "${query}"`).trim();
const sh = (script: string, ...args: string[]) => execFileSync("sh", [script, ...args], { encoding: "utf8" });
const healthy = async (s: Stack) => { try { return (await fetch(`${s.url}/api/health`)).ok; } catch { return false; } };
const waitHealthy = async (s: Stack) => { for (let i = 0; i < 60; i++) { if (await healthy(s)) return; await new Promise((r) => setTimeout(r, 500)); } throw new Error("never became healthy"); };
const mediaIds = (s: Stack) => sql(s, "SELECT id FROM app.media ORDER BY id").split("\n");
async function hashes(page: Page, s: Stack) {
  const result: string[] = [];
  for (const id of mediaIds(s)) for (const variant of ["full", "card", "thumb"]) {
    const answer = await page.request.get(`${s.url}/api/media/${id}?variant=${variant}`);
    result.push(`${id} ${variant} ${answer.status()} ${createHash("sha256").update(await answer.body()).digest("hex")}`);
  }
  return result;
}
async function signIn(page: Page, s: Stack, password = who.password) {
  await page.context().clearCookies();
  await page.goto(`${s.url}/anmelden`);
  await page.getByLabel("E-Mail").fill(who.email);
  await page.getByLabel("Passwort", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Anmelden" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/anmelden"));
}

const provider = await startMockProvider({ port: 4010, host: "0.0.0.0" });
const key = "sk-drill-0123456789-WXYZ";
/** The stored key still opens: the provider receives it without anybody typing it again. */
async function keyWorks(page: Page, s: Stack) {
  const before = provider.requests.length;
  await page.goto(`${s.url}/einstellungen#ki`);
  await page.getByRole("button", { name: "Verbindung testen" }).click();
  await page.getByText("Text: funktioniert.").waitFor();
  assert.equal(provider.requests.slice(before).at(-1)!.headers.authorization, `Bearer ${key}`);
}

const [one, two] = [stack("garderobe-drill-a", 3320), stack("garderobe-drill-b", 3321)];
const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "de-DE" })).newPage();
page.setDefaultTimeout(15_000);
try {
  for (const s of [one, two]) { s.prepare(); s.down(); }
  // Keys that the rotation step of an earlier run left behind would open the photos in the wrong-key step.
  for (const name of ["garderobe-drill-a", "garderobe-drill-b"]) rmSync(`.data/stack/${name}`, { recursive: true, force: true });
  for (const s of [one, two]) s.prepare();
  one.up();
  let before: string[] = [];
  await step("account, photo and provider key are created", async () => {
    await page.goto(one.url);
    await page.getByLabel("Einrichtungscode").fill(one.env().SERVICE_PASSWORD_64_SETUP);
    await page.getByLabel("Wie sollen wir dich nennen?").fill("Drill");
    await page.getByLabel("E-Mail").fill(who.email);
    await page.getByLabel(/^Passwort/).fill(who.password);
    await page.getByRole("button", { name: "Konto anlegen" }).click();
    await page.getByRole("link", { name: "Weiter" }).click();
    await page.getByRole("button", { name: "Original behalten" }).click();
    await page.getByRole("link", { name: "Später einrichten" }).click();
    await page.getByRole("button", { name: "Später", exact: true }).click();
    await page.getByTestId("photos").setInputFiles(`${dir}/photo.jpg`);
    await page.locator("label").filter({ hasText: /^Schuhe$/ }).first().click();
    await page.getByText("Für einen vollständigen Look fehlt heute").waitFor();
    await page.goto(`${one.url}/einstellungen#ki`);
    await page.getByLabel("Base-URL").fill("http://host.docker.internal:4010/v1");
    await page.getByRole("textbox", { name: "API-Key" }).fill(key);
    await page.getByLabel("Modell für Bilder").fill("mock-vision");
    await page.getByLabel(/^Modell für Text/).fill("mock-text");
    await page.getByRole("button", { name: "Verbindung testen" }).click();
    await page.getByText("Text: funktioniert.").waitFor();
    before = await hashes(page, one);
    assert.ok(before.every((h) => h.includes(" 200 ")));
  });
  await step("a replaced web container keeps session, photo and key", async () => {
    const old = one.id("garderobe");
    one.compose("up", "-d", "--wait", "--force-recreate", "--no-deps", "garderobe");
    assert.notEqual(one.id("garderobe"), old);
    assert.deepEqual(await hashes(page, one), before);
    await keyWorks(page, one);
  });
  await step("a repeated migration changes nothing", async () => {
    const versions = () => sql(one, "SELECT version, checksum, applied_at FROM app.schema_migrations ORDER BY 1");
    const then = versions();
    one.compose("run", "--rm", "migrate");
    assert.equal(versions(), then);
    assert.deepEqual(await hashes(page, one), before);
  });
  await step("a failing migration reports an error, rolls back and leaves the app running", async () => {
    writeFileSync(`${dir}/0099_broken.sql`, "CREATE TABLE app.half_done (id int);\nSELECT no_such_function();\n");
    const env = `.data/stack/garderobe-drill-a`;
    const run = spawnSync("docker", ["compose", "-p", "garderobe-drill-a", "--env-file", `${env}/.env`, "-f", `${env}/compose.yaml`, "run", "--rm", "-v", `${process.cwd().replaceAll("\\", "/")}/${dir}/0099_broken.sql:/app/db/migrations/0099_broken.sql:ro`, "migrate"], { encoding: "utf8" });
    assert.notEqual(run.status, 0);
    const output = run.stdout + run.stderr;
    for (const [name, value] of Object.entries(one.env())) if (/PASSWORD|KEY|SECRET/.test(name)) assert.ok(!output.includes(value), `${name} leaked`);
    assert.equal(sql(one, "SELECT count(*) FROM pg_tables WHERE tablename = 'half_done'"), "0");
    assert.ok(await healthy(one));
    assert.deepEqual(await hashes(page, one), before);
  });
  await step("a password reset on the server ends the old session", async () => {
    const next = "another horse battery";
    execFileSync("docker", ["exec", "-i", one.id("garderobe"), "node", "/app/scripts/reset-password.mjs", who.email], { input: `${next}\n`, env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
    assert.equal((await page.request.get(`${one.url}/api/media/${mediaIds(one)[0]}?variant=card`)).status(), 404);
    await signIn(page, one, next);
    who.password = next;
  });
  await step("backup, then restore into a fresh installation with the original keys", async () => {
    sh("ops/backup.sh", one.id("garderobe"), one.id("postgresql"), `${dir}/backup`);
    await waitHealthy(one);
    const { GARDEROBE_IMAGE, SERVICE_URL_GARDEROBE_3000, ...original } = one.env();
    void GARDEROBE_IMAGE; void SERVICE_URL_GARDEROBE_3000;
    // Only the two encryption keys and the session secret move. Database passwords may be new.
    const keys = Object.fromEntries(Object.entries(original).filter(([k]) => /AIKEY|MEDIAKEY|AUTHSECRET/.test(k)));
    two.prepare(keys);
    two.up();
    sh("ops/restore.sh", two.id("garderobe"), two.id("postgresql"), `${dir}/backup`);
    await waitHealthy(two);
    await signIn(page, two);
    assert.deepEqual(await hashes(page, two), before);
    await keyWorks(page, two);
    two.compose("run", "--rm", "migrate");
    assert.deepEqual(await hashes(page, two), before);
  });
  await step("a wrong media key shows no photo, changes no file and makes no new key", async () => {
    const files = () => two.compose("exec", "-T", "garderobe", "sh", "-c", "cd /data/media && find . -type f -exec sha256sum {} + | sort").trim();
    const right = two.env().SERVICE_REALBASE64_32_MEDIAKEY;
    const then = files();
    two.prepare({ SERVICE_REALBASE64_32_MEDIAKEY: randomBytes(32).toString("base64") });
    two.compose("up", "-d", "garderobe");
    await new Promise((r) => setTimeout(r, 6_000));
    const up = await healthy(two);
    if (up) assert.ok((await hashes(page, two)).every((h) => !h.includes(" 200 ")));
    console.log(`     (app ${up ? "runs, photos answer with an error" : "refuses to start"})`);
    two.prepare({ SERVICE_REALBASE64_32_MEDIAKEY: right });
    two.compose("up", "-d", "--wait", "garderobe");
    assert.equal(files(), then);
    assert.deepEqual(await hashes(page, two), before);
  });
  await step("rotated keys open old data as long as the previous key is given", async () => {
    const { SERVICE_REALBASE64_32_AIKEY: ai, SERVICE_REALBASE64_32_MEDIAKEY: media } = two.env();
    two.prepare({
      SERVICE_REALBASE64_32_AIKEY: randomBytes(32).toString("base64"), ENCRYPTION_KEY_VERSION: "2", ENCRYPTION_KEY_PREVIOUS: `1:${ai}`,
      SERVICE_REALBASE64_32_MEDIAKEY: randomBytes(32).toString("base64"), MEDIA_ENCRYPTION_KEY_VERSION: "2", MEDIA_ENCRYPTION_KEY_PREVIOUS: `1:${media}`,
    });
    two.compose("up", "-d", "--wait", "garderobe");
    assert.deepEqual(await hashes(page, two), before);
    await keyWorks(page, two);
  });
  await step("malformed or missing keys stop the app with a clear message and without the value", async () => {
    const right = two.env().SERVICE_REALBASE64_32_AIKEY;
    for (const wrong of ["dG9vLXNob3J0", ""]) {
      two.prepare({ SERVICE_REALBASE64_32_AIKEY: wrong });
      two.compose("up", "-d", "garderobe");
      await new Promise((r) => setTimeout(r, 6_000));
      assert.equal(await healthy(two), false);
      const log = two.compose("logs", "--no-log-prefix", "garderobe");
      assert.match(log, /ENCRYPTION_KEY/);
      if (wrong) assert.ok(!log.includes(wrong));
    }
    two.prepare({ SERVICE_REALBASE64_32_AIKEY: right });
    two.compose("up", "-d", "--wait", "garderobe");
    await keyWorks(page, two);
  });
  console.log(`\n${results.length} steps passed`);
} finally {
  await browser.close();
  await provider.close();
  if (!process.env.KEEP_STACK) for (const s of [one, two]) s.down();
}
