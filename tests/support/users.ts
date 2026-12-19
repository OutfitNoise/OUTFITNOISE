import { randomUUID } from "node:crypto";
import pg from "pg";
import { authPool } from "@/lib/db/pools";
import { runAsUser } from "@/lib/db/user-transaction";
import { items, profiles } from "@/lib/db/schema";

/** A user with a profile row. Skips the registration path, which has its own tests. */
export async function createTestUser(): Promise<string> {
  const id = randomUUID();
  await authPool().query(`INSERT INTO auth."user" (id, name, email) VALUES ($1, 'Test', $2)`, [id, `${id}@example.test`]);
  await runAsUser(id, (tx) => tx.insert(profiles).values({ userId: id }));
  return id;
}

export async function createTestItem(userId: string, values: Partial<typeof items.$inferInsert> = {}): Promise<string> {
  const [row] = await runAsUser(userId, (tx) =>
    tx.insert(items).values({ userId, category: "top", layer: "base", ...values }).returning({ id: items.id }),
  );
  return row.id;
}

/** The setup account, for assertions about roles and for simulating tampering with the tables. */
export async function asAdmin<T>(work: (client: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME,
    user: process.env.DB_ADMIN_USER, password: process.env.DB_ADMIN_PASSWORD,
  });
  await client.connect();
  try {
    return await work(client);
  } finally {
    await client.end();
  }
}
