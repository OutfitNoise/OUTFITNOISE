// An installation from before the second language: German words in the data become ids, words of one's own stay as they are.
import { cpSync, mkdtempSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import pg from "pg";
import { afterAll, beforeAll, expect, it } from "vitest";
import { migrate } from "../../scripts/migrate.mjs";
import { startDatabase } from "../support/test-database";

const roles = [{ name: "garderobe_app", password: "app", schema: "app" }, { name: "garderobe_auth", password: "auth", schema: "auth" }];
const A = "language-user-a", B = "language-user-b";
const style = {
  fitsTop: { Oversized: "like", Hauteng: "avoid", "Wie bei Opa": "like" }, fitsBottom: { Hauteng: "avoid", "Wie bei Opa": "like" }, colors: ["Dunkelblau", "Mauve"], metals: ["Silber"], goals: ["Weniger kaufen", "Barfuß gehen"],
  tone: "Direkt und ehrlich", omit: ["Noten"], sizes: [{ kind: "Schuhe", value: "44" }, { kind: "Hut", value: "58" }], budget: 120, neverText: "keine Rüschen",
};
const found = {
  category: { value: "top", certainty: "recognized" }, color: { value: { name: "dunkelgrün", hex: "#1f4d3a" }, certainty: "recognized" }, pattern: { value: "uni", certainty: "recognized" },
  material: { value: "Wolle", certainty: "estimated" }, seasons: { value: ["herbst", "winter"], certainty: "estimated" }, secondaryColors: { value: [{ name: "weiß", hex: "#ffffff" }], certainty: "recognized" },
};

let db: Awaited<ReturnType<typeof startDatabase>>;
const query = async (text: string, values: unknown[] = []) => {
  const client = new pg.Client(db.connection);
  await client.connect();
  try { return (await client.query(text, values)).rows; } finally { await client.end(); }
};

beforeAll(async () => {
  db = await startDatabase();
  const old = mkdtempSync(path.join(os.tmpdir(), "migrations-"));
  for (const file of readdirSync("db/migrations").filter((f) => f < "0011")) cpSync(`db/migrations/${file}`, path.join(old, file));
  await migrate({ connection: db.connection, roles, migrationsDir: old, log: () => {} });
  await query(`INSERT INTO auth."user" (id, name, email, role) VALUES ('${A}', 'A', 'a@lang.test', 'operator'), ('${B}', 'B', 'b@lang.test', 'member')`);
  await query("INSERT INTO app.profiles (user_id, display_name, favorite_colors, style) VALUES ($1, 'A', $2, $3), ($4, 'B', '{}', '{}')", [A, ["Blau", "Mauve"], style, B]);
  await query(`INSERT INTO app.items (user_id, name, category, color_name, pattern, material, seasons, secondary_colors) VALUES
    ($1, 'Schwarzer Pullover', 'top', 'Dunkelgrün', 'uni', 'Wolle', '{herbst,winter}', $2), ($1, 'Rot', 'pants', 'Altrosa', 'Paisley', 'Cupro', '{}', '[]'), ($1, 'Leer', 'shoes', NULL, NULL, NULL, '{}', '[]')`,
  [A, JSON.stringify([{ name: "weiß", hex: "#ffffff" }, { name: "Altrosa", hex: "#c08080" }])]);
  await query("INSERT INTO app.learned_preferences (user_id, key, weight) VALUES ($1, 'color:dunkelgrün', 0.5), ($1, 'color:altrosa', 0.2), ($2, 'color:rot', -0.5)", [A, B]);
  await query("INSERT INTO app.sightings (user_id, verdict, facts) VALUES ($1, 'ignore', $2)", [A, { colorName: "offwhite", pattern: "gestreift", subcategory: "Schal" }]);
  await query("INSERT INTO app.outfit_ratings (user_id, request_key, occasion, status, provider_host, model, result) VALUES ($1, gen_random_uuid(), 'casual', 'done', 'ai.example', 'v', $2), ($1, gen_random_uuid(), 'casual', 'done', 'ai.example', 'v', '{\"overall\": 7}')",
    [A, { overall: 6, summary: "Schwarz passt.", omit: ["Noten"], detections: [{ status: "new_item", itemId: null, candidateIds: [], found }] }]);
  await query("INSERT INTO app.ai_settings (user_id, base_url, text_model, rerank_enabled) VALUES ($1, 'https://ai.example/v1', 't', true), ($2, 'https://ai.example/v1', 't', false)", [A, B]);
  await migrate({ connection: db.connection, roles, migrationsDir: path.resolve("db/migrations"), log: () => {} });
}, 120_000);
afterAll(() => { db?.stop(); });

it("keeps everybody in German and turns their answers into ids", async () => {
  const [a, b] = await query("SELECT locale, formats, favorite_colors, style FROM app.profiles ORDER BY user_id");
  expect(a).toEqual({
    locale: "de", formats: {}, favorite_colors: ["blue", "Mauve"],
    style: {
      fitsTop: { Oversized: "like", Hauteng: "avoid", "Wie bei Opa": "like" }, fitsBottom: { Hauteng: "avoid", "Wie bei Opa": "like" }, colors: ["navy", "Mauve"], metals: ["silver"], goals: ["buy_less", "Barfuß gehen"],
      tone: ["direct"], omit: ["scores"], sizes: [{ kind: "shoes", value: "44" }, { kind: "Hut", value: "58" }], budget: 120, neverText: "keine Rüschen",
    },
  });
  expect(b).toMatchObject({ locale: "de", style: {} });
});

it("turns the attributes of garments into ids and leaves names and unknown words alone", async () => {
  expect(await query("SELECT name, color_name, pattern, material, seasons, secondary_colors FROM app.items ORDER BY name")).toEqual([
    { name: "Leer", color_name: null, pattern: null, material: null, seasons: [], secondary_colors: [] },
    { name: "Rot", color_name: "Altrosa", pattern: "Paisley", material: "Cupro", seasons: [], secondary_colors: [] },
    { name: "Schwarzer Pullover", color_name: "dark_green", pattern: "plain", material: "wool", seasons: ["autumn", "winter"], secondary_colors: [{ name: "white", hex: "#ffffff" }, { name: "Altrosa", hex: "#c08080" }] },
  ]);
});

it("keeps what was learned, seen and rated", async () => {
  expect(await query("SELECT key, weight FROM app.learned_preferences ORDER BY key")).toMatchObject([{ key: "color:altrosa" }, { key: "color:dark_green", weight: 0.5 }, { key: "color:red", weight: -0.5 }]);
  expect(await query("SELECT facts FROM app.sightings")).toEqual([{ facts: { colorName: "off_white", pattern: "striped", subcategory: "Schal" } }]);
  const [plain, rated] = (await query("SELECT result FROM app.outfit_ratings ORDER BY result ? 'omit'")).map((r) => r.result);
  expect(plain).toEqual({ overall: 7 });
  expect(rated).toMatchObject({ summary: "Schwarz passt.", omit: ["scores"], detections: [{ status: "new_item", found: {
    category: found.category, color: { value: { name: "dark_green", hex: "#1f4d3a" }, certainty: "recognized" }, pattern: { value: "plain" }, material: { value: "wool", certainty: "estimated" },
    seasons: { value: ["autumn", "winter"] }, secondaryColors: { value: [{ name: "white", hex: "#ffffff" }] },
  } }] });
});

it("protects the tables again and leaves no helper behind", async () => {
  expect(await query("SELECT relname FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relname IN ('profiles', 'items', 'learned_preferences', 'sightings', 'outfit_ratings') AND NOT relforcerowsecurity")).toEqual([]);
  expect(await query("SELECT to_regclass('app.word_ids') AS t, (SELECT count(*)::int FROM pg_proc WHERE proname IN ('word_id', 'answer_ids', 'color_ids', 'found_ids')) AS f")).toEqual([{ t: null, f: 0 }]);
});

it("asks again before the AI gets more data than the earlier switch named, and changes nothing else", async () => {
  expect(await query("SELECT base_url, text_model, rerank_enabled FROM app.ai_settings")).toEqual(Array(2).fill({ base_url: "https://ai.example/v1", text_model: "t", rerank_enabled: false }));
  expect(await query("SELECT relforcerowsecurity AS forced FROM pg_class WHERE oid = 'app.ai_settings'::regclass")).toEqual([{ forced: true }]);
});
