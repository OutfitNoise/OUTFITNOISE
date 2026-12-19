import "server-only";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { appPool } from "@/lib/db/pools";
import { requireUserId } from "@/lib/auth/session";

export type Tx = NodePgDatabase;

/**
 * Runs work as one user on one reserved connection. The id is transaction-local, so it can never leak to the next
 * borrower of the connection. Background jobs call this with the owner id of an already authorised job row;
 * request code uses withUserTransaction.
 */
export async function runAsUser<T>(userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  if (!userId) throw new Error("runAsUser needs a user id");
  const client = await appPool().connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('app.user_id', $1, true)", [userId]);
    const result = await work(drizzle(client));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch (rollbackError) {
      broken = rollbackError as Error;
    }
    throw error;
  } finally {
    // A connection whose rollback failed is destroyed, not reused.
    client.release(broken);
  }
}

/** The only entry for request code: the id comes from the verified session and nowhere else. */
export async function withUserTransaction<T>(work: (tx: Tx, userId: string) => Promise<T>): Promise<T> {
  const userId = await requireUserId();
  return runAsUser(userId, (tx) => work(tx, userId));
}
