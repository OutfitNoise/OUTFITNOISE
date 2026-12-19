import "server-only";
import { authPool } from "@/lib/db/pools";
import { drainDeletedFiles } from "@/lib/media/store";

/** Deletes one account with everything in it. Files follow right away through the deletion queue. */
export async function deleteAccount(userId: string): Promise<void> {
  const client = await authPool().connect();
  try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM auth."user" WHERE id = $1`, [userId]);
    // Someone must be able to invite: the oldest account takes over, and an empty installation opens setup again.
    await client.query(`UPDATE auth."user" SET role = 'operator' WHERE id = (SELECT id FROM auth."user" ORDER BY "createdAt" LIMIT 1)
      AND NOT EXISTS (SELECT 1 FROM auth."user" WHERE role = 'operator')`);
    await client.query(`UPDATE auth.setup_state SET consumed_at = NULL WHERE NOT EXISTS (SELECT 1 FROM auth."user")`);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
  await drainDeletedFiles().catch(() => {});
}
