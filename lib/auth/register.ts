import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import type { PoolClient } from "pg";
import { authPool } from "@/lib/db/pools";
import { env } from "@/lib/env";

export type Admission = { kind: "setup"; code: string } | { kind: "invitation"; token: string };
export type RegisterResult = { ok: true; userId: string } | { ok: false; error: "not_admitted" | "email_taken" };

const sha256 = (value: string) => createHash("sha256").update(value).digest();
export const hashToken = (token: string) => sha256(token).toString("hex");
export const newToken = () => randomBytes(32).toString("base64url");

async function admit(client: PoolClient, admission: Admission): Promise<"operator" | "member" | null> {
  if (admission.kind === "setup") {
    if (!timingSafeEqual(sha256(admission.code.trim()), sha256(env().setupToken))) return null;
    const { rowCount } = await client.query("UPDATE auth.setup_state SET consumed_at = now() WHERE consumed_at IS NULL");
    return rowCount === 1 ? "operator" : null;
  }
  const { rowCount } = await client.query(
    `UPDATE auth.invitation SET used_at = now()
      WHERE token_hash = $1 AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now()`,
    [hashToken(admission.token)],
  );
  return rowCount === 1 ? "member" : null;
}

/** Consumes the admission and creates the account in one transaction: both happen or neither. */
export async function registerAccount(input: {
  admission: Admission;
  name: string;
  email: string;
  password: string;
}): Promise<RegisterResult> {
  const passwordHash = await hashPassword(input.password);
  const email = input.email.trim().toLowerCase();
  const client = await authPool().connect();
  let broken = false;
  try {
    await client.query("BEGIN");
    const role = await admit(client, input.admission);
    if (!role) {
      await client.query("ROLLBACK");
      return { ok: false, error: "not_admitted" };
    }
    const userId = randomBytes(16).toString("hex");
    const created = await client.query(
      `INSERT INTO auth."user" (id, name, email, role) VALUES ($1, $2, $3, $4) ON CONFLICT (email) DO NOTHING`,
      [userId, input.name.trim(), email, role],
    );
    if (created.rowCount !== 1) {
      await client.query("ROLLBACK");
      return { ok: false, error: "email_taken" };
    }
    await client.query(
      `INSERT INTO auth.account (id, "accountId", "providerId", "userId", password) VALUES ($1, $2, 'credential', $2, $3)`,
      [randomBytes(16).toString("hex"), userId, passwordHash],
    );
    await client.query("COMMIT");
    return { ok: true, userId };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => (broken = true));
    throw error;
  } finally {
    client.release(broken);
  }
}

export async function setupIsOpen(): Promise<boolean> {
  const { rows } = await authPool().query("SELECT consumed_at IS NULL AS open FROM auth.setup_state");
  return rows[0]?.open === true;
}
