// Writes .env.local with fresh random secrets for local development. Never overwrites an existing file.
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";

const file = ".env.local";
if (existsSync(file)) {
  console.log(`${file} exists, nothing changed`);
} else {
  const secret = () => randomBytes(24).toString("hex");
  const key = () => randomBytes(32).toString("base64");
  const port = process.env.APP_PORT ?? "3200";
  mkdirSync(".data/media", { recursive: true });
  writeFileSync(
    file,
    [
      `BETTER_AUTH_URL=http://localhost:${port}`,
      `PORT=${port}`,
      `BETTER_AUTH_SECRET=${secret()}`,
      `SETUP_TOKEN=${secret()}`,
      `ENCRYPTION_KEY=${key()}`,
      `MEDIA_ENCRYPTION_KEY=${key()}`,
      "DB_HOST=127.0.0.1",
      "DB_PORT=54329",
      "DB_NAME=garderobe",
      "DB_ADMIN_USER=postgres",
      `DB_ADMIN_PASSWORD=${secret()}`,
      "DB_USER=garderobe_app",
      `DB_PASSWORD=${secret()}`,
      "AUTH_DB_USER=garderobe_auth",
      `AUTH_DB_PASSWORD=${secret()}`,
      "MEDIA_ROOT=.data/media",
      "",
    ].join("\n"),
    { mode: 0o600 },
  );
  console.log(`${file} written`);
}
