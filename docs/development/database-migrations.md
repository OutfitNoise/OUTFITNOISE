# Database migrations

PostgreSQL 16. Migrations are plain SQL files in `db/migrations`, run in the order of their number by `scripts/migrate.mjs`. In production, the job `migrate` runs them before the app starts.

## Rules

- **A published migration never changes.** `ci/migrations.json` holds the checksums, and the pipeline and the migration job refuse a change.
- Each file runs in its own transaction. If it fails, nothing of it stays.
- Migrations only run forward. If data changes, write in the header of the file what happens and how the way back looks.
- The old app version may still run while the migration works. Prefer steps that both versions understand.

## Add one

1. Create the next number, for example `db/migrations/0016_short_name.sql`.
2. Change the Drizzle schema in `lib/db/schema.ts` to match.
3. A new table with data of people needs an owner column `user_id`, `ENABLE` and `FORCE ROW LEVEL SECURITY`, a policy, and only the rights that the role `garderobe_app` needs. Look at the existing files.
4. Try it, and enter the checksum:

   ```sh
   pnpm migrate
   node ci/check-repo.mjs --migrations
   ```

5. Write a test in `tests/db`. If existing data changes, also test the upgrade (`tests/db/upgrade.test.ts`).
6. Add a row to the table in [Updates and rollback](../deployment/updates.md#versions-that-change-the-database) and a line to the [changelog](../../CHANGELOG.md).

## Roles

| Role | Used by | May |
| --- | --- | --- |
| Administration account (`POSTGRES_USER`) | Database and job `migrate` | Create roles and tables |
| `garderobe_owner` | Nobody signs in with it | Owns the tables |
| `garderobe_app` | The app | Read and write the rows of the current person |
| `garderobe_auth` | The app, only for accounts and sessions | Schema `auth` |
