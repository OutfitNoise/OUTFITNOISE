// Server console recovery: docker exec -it <web container> node /app/scripts/reset-password.mjs person@example.org
// Reads the new password without showing it. Nothing is logged, and every session of the account ends.
import { randomUUID, scryptSync, randomBytes } from "node:crypto";
import pg from "pg";

const email = process.argv[2]?.trim().toLowerCase();
if (!email) { console.error("Usage: node reset-password.mjs <email>"); process.exit(1); }

async function readHidden(prompt) {
  process.stdout.write(prompt);
  if (process.stdin.isTTY) process.stdin.setRawMode(true);
  let value = "";
  for await (const chunk of process.stdin) {
    for (const char of chunk.toString("utf8")) {
      if (char === "\u0003") process.exit(130);
      if (char === "\r" || char === "\n") { if (process.stdin.isTTY) process.stdin.setRawMode(false); process.stdout.write("\n"); process.stdin.pause(); return value; }
      value = char === "\u007f" ? value.slice(0, -1) : value + char;
    }
  }
  return value;
}
const password = await readHidden("New password (at least 10 characters, hidden): ");
if (password.length < 10 || password.length > 128) { console.error("The password needs 10 to 128 characters."); process.exit(1); }
// Same parameters and format as Better Auth: "<hex salt>:<hex key>".
const salt = randomBytes(16).toString("hex");
const key = scryptSync(password.normalize("NFKC"), salt, 64, { N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2 });
const client = new pg.Client({ host: process.env.DB_HOST, port: Number(process.env.DB_PORT), database: process.env.DB_NAME, user: process.env.AUTH_DB_USER, password: process.env.AUTH_DB_PASSWORD });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows } = await client.query(`SELECT id FROM auth."user" WHERE email = $1 FOR UPDATE`, [email]);
  if (!rows[0]) throw new Error("No account with this address.");
  const updated = await client.query(`UPDATE auth.account SET password = $1, "updatedAt" = now() WHERE "userId" = $2 AND "providerId" = 'credential'`, [`${salt}:${key.toString("hex")}`, rows[0].id]);
  if (updated.rowCount === 0) await client.query(`INSERT INTO auth.account (id, "accountId", "providerId", "userId", password) VALUES ($1, $2, 'credential', $2, $3)`, [randomUUID(), rows[0].id, `${salt}:${key.toString("hex")}`]);
  // Deleted, not expired: the app compares the end of a session with its own clock.
  await client.query(`DELETE FROM auth.session WHERE "userId" = $1`, [rows[0].id]);
  await client.query("COMMIT");
  console.log("Password changed. All devices of this account are signed out.");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
