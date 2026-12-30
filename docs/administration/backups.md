# Backups, restore and server migration

A complete backup has three parts. Without one of them, you cannot get everything back.

| Part | Contains | Made by |
| --- | --- | --- |
| `database.dump` | Accounts, pieces, looks, settings | `ops/backup.sh` |
| `media.tar` | The encrypted photos | `ops/backup.sh` |
| The two keys and their version numbers | See [Encryption keys](../configuration/encryption.md) | **You**, in a password manager, separate from the rest |

The commands on this page run on the Docker host, in the folder of the repository (or a folder with `ops/`). They need `sh`, Docker and `sha256sum`. On Windows, use Git Bash or WSL.

## Find the containers

Docker Compose, in the folder with `docker-compose.yml`:

```sh
WEB=$(docker compose ps -q garderobe)
DB=$(docker compose ps -q postgresql)
```

Coolify: `docker ps` shows the names. The app starts with `garderobe-`, the database with `postgresql-`.

```sh
WEB=<name of the app container>
DB=<name of the database container>
```

## Backup

Replace the folder. It must be outside the installation. **The app stops for the time of the copy** and starts again by itself, also after an error.

```sh
sh ops/backup.sh "$WEB" "$DB" "/backup/outfitnoise-$(date +%F)"
```

This gives `database.dump`, `media.tar` and `SHA256SUMS`. Only your user can read them. The database is not encrypted in the backup, so treat the files as private data.

**Copy the folder to another computer.** Docker volumes survive an update, but not the loss of the server.

Check a backup at any time:

```sh
(cd /backup/outfitnoise-2026-12-24 && sha256sum -c SHA256SUMS)
```

## Automatic backup

Example for cron on Linux, every night at 03:30 (`sudo crontab -e`). Replace both paths. With Docker Compose:

```text
30 3 * * * cd /opt/outfitnoise && sh ops/backup.sh "$(docker compose ps -q garderobe)" "$(docker compose ps -q postgresql)" "/backup/outfitnoise-$(date +\%F)" >> /var/log/outfitnoise-backup.log 2>&1
```

In a crontab, `%` needs the `\` in front of it. The script deletes no old backups: decide yourself how many you keep. It also does not copy them to another computer, for this use for example `rsync` or `restic`.

The database backup of Coolify copies only the database, **not the photos**. It does not replace this backup.

## Restore

> **Data loss:** a restore replaces the whole database content of the target. Everything that was entered after the backup is gone. Never try it in the running installation, use a second one for a test.

The target must be a running installation of the **same version** as the one that made the backup, with the **old keys**. Update after the restore, not before.

1. Prepare the target:
   - The same server after a failed update: enter the old version in `GARDEROBE_IMAGE` and start it.
   - A new server: see [Move to another server](#move-to-another-server).
2. Set `WEB` and `DB` as above and run:

   ```sh
   sh ops/restore.sh "$WEB" "$DB" /backup/outfitnoise-2026-12-24
   ```

   The script checks the checksums first. It restores the database in one transaction: if something fails, the old content stays. Photos are added, existing files with the same name are replaced.
3. Check: `/api/health` answers `{"ok":true}`, you can sign in, and **a photo opens**. Only the photo proves that the key is right.

## Move to another server

1. On the old server, make a backup and stop the app, so that nobody enters anything after it.
2. Copy the backup folder to the new server.
3. Create the installation there with the **old keys**:
   - **Docker Compose:** copy `docker-compose.yml`, `ops/` and the old `.env`. Do **not** run `setup.sh`: it would create new keys.
   - **Coolify:** create the service, and before the first deployment enter the old values of `SERVICE_REALBASE64_32_AIKEY` and `SERVICE_REALBASE64_32_MEDIAKEY`, and the version variables if you ever changed a key. Database passwords may be new.
4. If the address changes, set `BETTER_AUTH_URL` (Docker Compose) or the domain (Coolify).
5. Start it and wait until `garderobe` is healthy.
6. Do steps 2 and 3 of [Restore](#restore).
7. Change the DNS entry. Delete the old installation only when everything works.

## If a key is lost

| Lost | What happens |
| --- | --- |
| `ENCRYPTION_KEY` | Photos and data are fine. Everybody enters their API key or signs in with ChatGPT again |
| `MEDIA_ENCRYPTION_KEY` | The photos are lost. Pieces and all details stay, people can take new photos |
| `BETTER_AUTH_SECRET` | Everybody signs in again |
| Database passwords | Enter new values. The migration job sets those of the app roles |

Before you give up: look for the value in the old `.env`, in Coolify, in your password manager and in the environment of the old container (`docker inspect <container>`, the output contains secrets).

## Tested

The pipeline runs a backup, a restore into a new installation and a start with wrong keys at each change (`tests/ops/drill.mts`). It does not test your server: try a restore once yourself.
