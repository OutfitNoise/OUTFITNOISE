// Key rotation, leftovers on the photo volume, broken connections and failed migrations.
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, utimesSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { rename } from "node:fs/promises";
import { sql } from "drizzle-orm";
import pg from "pg";
import sharp from "sharp";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { deleteAiSettings, loadProviderAccess, readAiSettings, saveAiSettings } from "@/lib/ai/credentials";
import { aiCredentials } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { env } from "@/lib/env";
import { processPhoto, type Picture } from "@/lib/media/process";
import { drainDeletedFiles, loadItemPhoto, readVariant, StorageFullError, storePictures, sweepOrphans } from "@/lib/media/store";
import { migrate } from "../../scripts/migrate.mjs";
import { startDatabase } from "../support/test-database";
import { asAdmin, createTestItem, createTestUser } from "../support/users";

vi.mock("node:fs/promises", async (original) => {
  const real = await original<typeof import("node:fs/promises")>();
  return { ...real, rename: vi.fn(real.rename) };
});

let pictures: Picture[];
beforeAll(async () => { pictures = await processPhoto(await sharp({ create: { width: 300, height: 400, channels: 3, background: "#cccccc" } }).jpeg().toBuffer()); });
const addPhoto = async (user: string) => {
  const itemId = await createTestItem(user);
  await storePictures(user, pictures, async () => ({ owner: { itemId }, result: null }));
  return itemId;
};
const files = (user: string) => asAdmin(async (c) => (await c.query("SELECT file_name FROM app.media_variants WHERE user_id = $1", [user])).rows.map((r) => path.join(env().mediaRoot, r.file_name as string)));
const settings = { baseUrl: "https://ai.example/v1", visionModel: "v", textModel: "t", imageModel: "", rerankEnabled: false, looksPhotos: false, productSearch: false, searchUsed: false, searchCountry: "DE" };

describe("API key", () => {
  const original = { ...env().aiKeys };
  afterEach(() => { env().aiKeys = original; });
  const access = (user: string) => runAsUser(user, (tx) => loadProviderAccess(tx, user));

  it("moves to the new key of the installation on use, so that the old one can go", async () => {
    const user = await createTestUser();
    await runAsUser(user, (tx) => saveAiSettings(tx, user, { ...settings, apiKey: "words-instead-of-a-key" }));
    const [oldKey, newKey] = [original.keys.get(1)!, randomBytes(32)];
    env().aiKeys = { current: 2, keys: new Map([[2, newKey], [1, oldKey]]) };
    expect((await access(user))?.apiKey).toBe("words-instead-of-a-key");
    expect(await runAsUser(user, (tx) => tx.select({ v: aiCredentials.keyVersion }).from(aiCredentials))).toEqual([{ v: 2 }]);
    env().aiKeys = { current: 2, keys: new Map([[2, newKey]]) };
    expect((await access(user))?.apiKey).toBe("words-instead-of-a-key");
  });

  it("asks for the key again when the installation has lost its own, and says nothing else", async () => {
    const user = await createTestUser();
    await runAsUser(user, (tx) => saveAiSettings(tx, user, { ...settings, apiKey: "words-instead-of-a-key" }));
    env().aiKeys = { current: 1, keys: new Map([[1, randomBytes(32)]]) };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(access(user)).rejects.toMatchObject({ code: "unauthorized" });
    expect(log.mock.calls).toEqual([["ai key cannot be decrypted", { keyVersion: 1 }]]);
    log.mockRestore();
  });

  it("goes away with the provider, and one with control characters is never stored", async () => {
    const user = await createTestUser();
    await expect(runAsUser(user, (tx) => saveAiSettings(tx, user, { ...settings, apiKey: "words\r\nHost: evil" }))).rejects.toMatchObject({ code: "unauthorized" });
    expect(await runAsUser(user, (tx) => readAiSettings(tx, user))).toBeNull();
    await runAsUser(user, (tx) => saveAiSettings(tx, user, { ...settings, apiKey: "words-instead-of-a-key" }));
    await runAsUser(user, (tx) => deleteAiSettings(tx, user));
    expect(await runAsUser(user, (tx) => tx.$count(aiCredentials))).toBe(0);
    expect(await access(user)).toBeNull();
  });
});

describe("photo files", () => {
  it("removes old files that no row knows and leaves everything else", async () => {
    const itemId = await addPhoto(await createTestUser());
    const root = env().mediaRoot;
    const put = (name: string) => { const file = path.join(root, name); writeFileSync(file, "x"); return file; };
    const hex = () => randomBytes(16).toString("hex");
    const [orphan, halfWritten, fresh, foreign] = [put(`${hex()}.bin`), put(`${hex()}.bin.tmp`), put(`${hex()}.bin`), put("backup.tar")];
    const user = (await asAdmin((c) => c.query("SELECT user_id FROM app.items WHERE id = $1", [itemId]))).rows[0].user_id as string;
    const known = await files(user);
    const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
    for (const file of [orphan, halfWritten, foreign, ...known]) utimesSync(file, old, old);
    expect(await sweepOrphans()).toBe(2);
    expect([orphan, halfWritten, fresh, foreign].map(existsSync)).toEqual([false, false, true, true]);
    expect(known.every(existsSync)).toBe(true);
    expect(await loadItemPhoto(user, itemId)).not.toBeNull();
    expect(await sweepOrphans()).toBe(0);
  });

  it("keeps no row and no file when the disk is full or fails", async () => {
    const user = await createTestUser();
    for (const [code, expected] of [["ENOSPC", StorageFullError], ["EDQUOT", StorageFullError], ["EIO", /EIO/]] as const) {
      vi.mocked(rename).mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      await expect(addPhoto(user), code).rejects.toThrow(expected as never);
    }
    expect(await files(user)).toEqual([]);
  });

  it("cannot be read with a missing key version, and never follows a name that is a path", async () => {
    const user = await createTestUser();
    const itemId = await addPhoto(user);
    const { rows: [{ id }] } = await asAdmin((c) => c.query("SELECT id FROM app.media WHERE item_id = $1", [itemId]));
    const before = env().mediaKeys;
    env().mediaKeys = { current: 2, keys: new Map([[2, randomBytes(32)]]) };
    try { await expect(readVariant(user, id, "full")).rejects.toThrow("media key version"); } finally { env().mediaKeys = before; }
    const outside = path.join(mkdtempSync(path.join(os.tmpdir(), "outside-")), "keep.txt");
    writeFileSync(outside, "x");
    // The table itself refuses such a name; the code does not rely on that.
    await expect(asAdmin((c) => c.query("INSERT INTO app.media_gc (file_name) VALUES ($1)", [path.relative(env().mediaRoot, outside)])).then(() => drainDeletedFiles())).rejects.toThrow();
    await asAdmin((c) => c.query("DELETE FROM app.media_gc"));
    expect(existsSync(outside)).toBe(true);
  });
});

describe("database", () => {
  it("throws a broken connection away and goes on with a new one", async () => {
    const user = await createTestUser();
    await expect(runAsUser(user, (tx) => tx.execute(sql`SELECT pg_terminate_backend(pg_backend_pid())`))).rejects.toThrow();
    for (let i = 0; i < 6; i++) expect(await runAsUser(user, async (tx) => (await tx.execute(sql`SELECT current_setting('app.user_id') AS id`)).rows[0].id)).toBe(user);
    await expect(runAsUser("", async () => null)).rejects.toThrow("needs a user id");
  });

  it("rolls a failed migration back completely and refuses a changed one", async () => {
    const { connection, stop } = await startDatabase();
    try {
      const dir = mkdtempSync(path.join(os.tmpdir(), "migrations-"));
      const run = () => migrate({ connection, roles: [{ name: "garderobe_app", password: "x", schema: "app" }], migrationsDir: dir, log: () => {} });
      const file = (name: string, text: string) => writeFileSync(path.join(dir, name), text);
      file("0001_one.sql", "CREATE TABLE app.one (id int);");
      file("0002_two.sql", "CREATE TABLE app.two (id int); SELECT * FROM app.missing;");
      await expect(run()).rejects.toThrow("Migration 0002_two failed");
      const client = new pg.Client(connection);
      await client.connect();
      const state = async () => (await client.query("SELECT to_regclass('app.one') IS NOT NULL AS one, to_regclass('app.two') IS NOT NULL AS two, (SELECT count(*)::int FROM app.schema_migrations) AS n")).rows[0];
      expect(await state()).toEqual({ one: true, two: false, n: 1 });
      file("0002_two.sql", "CREATE TABLE app.two (id int);");
      await run();
      expect(await state()).toEqual({ one: true, two: true, n: 2 });
      file("0001_one.sql", "CREATE TABLE app.one (id bigint);");
      await expect(run()).rejects.toThrow("Migration 0001_one was changed");
      await client.end();
    } finally {
      stop();
    }
  });
});
