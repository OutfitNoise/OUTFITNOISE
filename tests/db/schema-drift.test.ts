import { readdirSync } from "node:fs";
import { getTableColumns, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { EXPECTED_SCHEMA_VERSION } from "@/lib/db/schema-version";
import { asAdmin } from "../support/users";

const normal: Record<string, string> = {
  "timestamp with time zone": "timestamptz", "double precision": "float8", real: "float4", smallint: "int2", integer: "int4",
  bigint: "int8", boolean: "bool",
};

it("keeps the typed schema identical to the migrated database", async () => {
  const db = await asAdmin((c) =>
    c.query("SELECT table_schema || '.' || table_name AS t, column_name AS c, udt_name AS u, is_nullable AS n FROM information_schema.columns WHERE table_schema IN ('app','auth')"),
  );
  const actual = db.rows.map((r) => `${r.t}.${r.c} ${r.u} ${r.n === "YES" ? "null" : "not null"}`).sort();
  const typed = Object.values(schema)
    .filter((t) => is(t, PgTable))
    .flatMap((t) => {
      const { schema: s, name } = getTableConfig(t as PgTable);
      return Object.values(getTableColumns(t as PgTable)).map((col) => {
        const type = col.getSQLType();
        const udt = type.endsWith("[]") ? `_${type.slice(0, -2)}` : (normal[type] ?? type);
        return `${s}.${name}.${col.name} ${udt} ${col.notNull ? "not null" : "null"}`;
      });
    })
    .sort();
  expect(typed).toEqual(actual);
});

it("expects exactly the newest migration", () => {
  expect(`${EXPECTED_SCHEMA_VERSION}.sql`).toBe(readdirSync("db/migrations").sort().at(-1));
});
