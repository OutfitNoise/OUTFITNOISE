import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import pg from "pg";
import { beforeAll, describe, expect, it } from "vitest";
import { appPool, authPool } from "@/lib/db/pools";
import { items, outfitItems, outfits } from "@/lib/db/schema";
import { runAsUser } from "@/lib/db/user-transaction";
import { asAdmin, createTestItem, createTestUser } from "../support/users";

let a: string;
let b: string;
let itemA: string;
let itemB: string;

beforeAll(async () => {
  [a, b] = [await createTestUser(), await createTestUser()];
  [itemA, itemB] = [await createTestItem(a, { name: "von A" }), await createTestItem(b, { name: "von B" })];
});

const code = (promise: Promise<unknown>) =>
  promise.then(() => "no error", (e) => (e.cause?.code ?? e.code) as string);

describe("row-level security with the real runtime role", () => {
  it("shows A only rows of A although the query has no owner filter", async () => {
    expect(await runAsUser(a, (tx) => tx.select({ name: items.name }).from(items))).toEqual([{ name: "von A" }]);
  });

  it("returns no private rows without a user context, in any table", async () => {
    const tables = await asAdmin((c) =>
      c.query("SELECT relname FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relkind = 'r' AND relrowsecurity"),
    );
    expect(tables.rowCount).toBe(23);
    for (const { relname } of tables.rows) {
      expect((await appPool().query(`SELECT * FROM app.${relname}`)).rowCount, relname).toBe(0);
    }
    expect(await code(appPool().query("INSERT INTO app.items (user_id, category) VALUES ($1, 'top')", [a]))).toBe("42501");
  });

  it("blocks foreign ids for update and delete, foreign inserts and owner changes", async () => {
    await runAsUser(a, async (tx) => {
      expect((await tx.execute(sql`UPDATE items SET name = 'x' WHERE id = ${itemB}`)).rowCount).toBe(0);
      expect((await tx.execute(sql`DELETE FROM items WHERE id = ${itemB}`)).rowCount).toBe(0);
    });
    expect(await code(runAsUser(a, (tx) => tx.insert(items).values({ userId: b, category: "top" })))).toBe("42501");
    expect(await code(runAsUser(a, (tx) => tx.execute(sql`UPDATE items SET user_id = ${b} WHERE id = ${itemA}`)))).toBe("42501");
  });

  it("refuses an own outfit that references a foreign garment", async () => {
    const attempt = runAsUser(a, async (tx) => {
      const [o] = await tx.insert(outfits).values({ userId: a, comboKey: "x", source: "manual" }).returning();
      await tx.insert(outfitItems).values({ userId: a, outfitId: o.id, itemId: itemB, slot: "top" });
    });
    expect(await code(attempt)).toBe("23503");
  });

  it("leaves no user context behind after a failed transaction", async () => {
    await expect(runAsUser(a, async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    const seen = await Promise.all(Array.from({ length: 4 }, () => appPool().query("SELECT app.current_user_id() AS id")));
    expect(seen.map((r) => r.rows[0].id)).toEqual([null, null, null, null]);
  });

  it("never mixes users across 1000 alternating requests on a pool of four", async () => {
    const names = await Promise.all(
      Array.from({ length: 1000 }, (_, i) => runAsUser(i % 2 ? a : b, (tx) => tx.select({ name: items.name }).from(items))),
    );
    names.forEach((rows, i) => expect(rows).toEqual([{ name: i % 2 ? "von A" : "von B" }]));
  });
});

describe("roles", () => {
  it("owns nothing, cannot bypass RLS and cannot become a privileged role", async () => {
    const { rows } = await asAdmin((c) =>
      c.query(`SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin,
        (SELECT count(*)::int FROM pg_class WHERE relowner = r.oid) AS owns,
        (SELECT count(*)::int FROM pg_auth_members WHERE member = r.oid) AS memberships
        FROM pg_roles r WHERE rolname LIKE 'garderobe_%' ORDER BY 1`),
    );
    const none = { rolsuper: false, rolbypassrls: false, rolcreaterole: false, rolcreatedb: false, memberships: 0 };
    expect(rows).toMatchObject([
      { rolname: "garderobe_app", ...none, rolcanlogin: true, owns: 0 },
      { rolname: "garderobe_auth", ...none, rolcanlogin: true, owns: 0 },
      { rolname: "garderobe_owner", ...none, rolcanlogin: false },
    ]);
  });

  it("forces RLS on every table except the two documented technical ones", async () => {
    const { rows } = await asAdmin((c) =>
      c.query(`SELECT relname FROM pg_class WHERE relnamespace = 'app'::regnamespace AND relkind = 'r'
        AND NOT (relrowsecurity AND relforcerowsecurity) ORDER BY 1`),
    );
    expect(rows.map((r) => r.relname)).toEqual(["media_gc", "schema_migrations"]);
  });

  it("separates the auth and the app account", async () => {
    expect(await code(appPool().query(`SELECT * FROM auth."user"`))).toBe("42501");
    expect(await code(authPool().query("SELECT * FROM app.items"))).toBe("42501");
    expect(await code(appPool().query("CREATE TABLE app.x (id int)"))).toBe("42501");
    expect(await code(appPool().query("SET ROLE garderobe_owner"))).toBe("42501");
    expect(await code(appPool().query("UPDATE app.schema_migrations SET checksum = ''"))).toBe("42501");
  });

  it("rejects the runtime account without its password", async () => {
    const client = new pg.Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: "garderobe", user: "garderobe_app", password: "wrong" });
    expect(await code(client.connect())).toBe("28P01");
  });
});

describe("database rules that protect against later mistakes", () => {
  it("removes everything with the account and queues the files for deletion", async () => {
    const user = await createTestUser();
    const item = await createTestItem(user);
    const file = `${randomUUID().replaceAll("-", "")}.bin`;
    await runAsUser(user, async (tx) => {
      const m = await tx.execute<{ id: string }>(sql`INSERT INTO media (user_id, item_id) VALUES (${user}, ${item}) RETURNING id`);
      await tx.execute(sql`INSERT INTO media_variants (user_id, media_id, variant, file_name, mime, bytes, width, height, key_version)
        VALUES (${user}, ${m.rows[0].id}, 'thumb', ${file}, 'image/webp', 1, 1, 1, 1)`);
    });
    expect((await appPool().query("SELECT * FROM app.known_media_files($1)", [[file]])).rowCount).toBe(1);
    await authPool().query(`DELETE FROM auth."user" WHERE id = $1`, [user]);
    expect((await appPool().query("SELECT * FROM app.known_media_files($1)", [[file]])).rowCount).toBe(0);
    expect((await appPool().query("SELECT file_name FROM app.media_gc WHERE file_name = $1", [file])).rowCount).toBe(1);
    const left = await asAdmin((c) => c.query("SELECT count(*)::int AS n FROM app.profiles WHERE user_id = $1", [user]));
    expect(left.rows[0].n).toBe(0);
  });
});
