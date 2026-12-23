# Installation with Docker Compose

For your own server without Coolify. The basis is `docker-compose.yml`. For Coolify, read [installation-coolify.md](installation-coolify.md). Both files describe the same installation with the same image. `ci/compose-check.mjs` checks this at every change.

## What you need

- Docker with Compose v2 (`docker compose version`).
- An image of OUTFITNOISE with a fixed version or digest, for example `ghcr.io/<account>/outfitnoise:1.2.3`. How an image is made: [ci.md](ci.md#publishing).
- For a private image, once `docker login ghcr.io` with a token that has only `read:packages`.

## First setup

In the folder with `docker-compose.yml`:

```sh
sh scripts/setup.sh --image ghcr.io/<account>/outfitnoise:1.2.3 --url https://clothes.example.org
docker compose up -d --wait
```

On Windows (PowerShell 5.1 or 7):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/<account>/outfitnoise:1.2.3 -Url https://clothes.example.org
docker compose up -d --wait
```

The script creates `.env`, and only if there is none yet:

- Every secret comes from the random generator of the system: 32 bytes, as 64 hex characters or as Base64 for the two keys. There are no default passwords.
- Only you can read the file (Linux and macOS: mode 600, Windows: only you, SYSTEM and administrators).
- It prints no value on the screen.
- If `.env` already exists, it changes nothing. If a required value is missing in it, the script stops and also changes nothing.
- If volumes of this installation exist but no `.env`, it stops. Then the old keys are missing. Restore `.env` from the backup (see below).

It never creates new keys or database passwords for an existing installation, also not in a second run.

| Option | Default | Meaning |
| --- | --- | --- |
| `--image` / `-Image` | required | Image with version or digest |
| `--url` / `-Url` | `http://localhost:<port>` | Address where people open the app, without a path |
| `--port` / `-Port` | `3000` | Port on the host |
| `--dir` / `-Dir` | Folder above `scripts` | Place of `.env` |

## First account

1. Open the address from `--url`. You can choose the language at the top of the page.
2. Enter the setup code from `.env` (line `SETUP_TOKEN`). It works exactly once.
3. Invite more people under Settings → Invitations. There is no open registration.

**Immediately after that:** copy `ENCRYPTION_KEY` and `MEDIA_ENCRYPTION_KEY` from `.env` into your password manager. Without them, API keys and photos are lost, even with a backup.

## Variables in `.env`

| Name | Required | Content |
| --- | --- | --- |
| `GARDEROBE_IMAGE` | yes | Image with version or digest |
| `BETTER_AUTH_URL` | yes | Public address, exactly as in the browser |
| `BETTER_AUTH_SECRET` | yes | Signs sessions |
| `SETUP_TOKEN` | yes | One-time code for the first account |
| `ENCRYPTION_KEY`, `MEDIA_ENCRYPTION_KEY` | yes | Base64 for 32 bytes. Back them up separately from the volumes |
| `DB_PASSWORD`, `AUTH_DB_PASSWORD` | yes | Passwords of the app role and the account role |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | yes | Administration account of the database. Only the database and the migration job get it, never the app |
| `GARDEROBE_BIND` | no, `127.0.0.1` | Address on the host. `0.0.0.0` makes the app reachable in the network |
| `GARDEROBE_PORT` | no, `3000` | Port on the host |
| `*_KEY_VERSION`, `*_KEY_PREVIOUS` | no | Only for a key change, see the [README](../README.md#configuration) |
| `SMTP_URL`, `MAIL_FROM`, `AI_ALLOWED_PRIVATE_HOSTS`, `DEFAULT_AI_*`, `WEATHER_URL`, `GEOCODING_URL`, `MEDIA_QUOTA_MB` | no | As described in `.env.example` |

If a required value is missing or empty, Compose starts no container and gives the name.

## Behind a reverse proxy

By default the app listens only on `127.0.0.1:3000`. Point your proxy (Caddy, nginx, Traefik) with HTTPS to it and set `BETTER_AUTH_URL` to the HTTPS address. The database never gets a port on the host. The proxy should wait at least 180 seconds for an answer, because an online search can take that long.

In a home network without a proxy: `GARDEROBE_BIND=0.0.0.0` and `BETTER_AUTH_URL=http://<IP>:3000`. Without HTTPS, camera and installation as an app do not work in many browsers.

## Backup

On the Docker host. The app stops for a short time during the copy:

```sh
ops/backup.sh "$(docker compose ps -q garderobe)" "$(docker compose ps -q postgresql)" /backup/2026-12-22
```

This gives `database.dump`, `media.tar` and checksums. Copy the folder and, **separately from it**, `.env` to another computer. The keys are not in the backup on purpose.

## Restore

1. Put `docker-compose.yml` and the saved `.env` into an empty folder. Do not run `setup.sh`: it would create new keys that cannot read the old photos.
2. `docker compose up -d --wait`.
3. `ops/restore.sh "$(docker compose ps -q garderobe)" "$(docker compose ps -q postgresql)" /backup/2026-12-22`
4. Sign in and open a photo.

With a wrong photo key the app runs, but shows no pictures and changes no file.

## Update

1. Make a backup.
2. Set `GARDEROBE_IMAGE` in `.env` to the new version.
3. `docker compose up -d --wait`. The job `migrate` runs before the app, each migration in its own transaction. If one fails, the job ends with an error, the app does not start again and the database stays in the last good state.

## Back to the old version

1. Enter the old version in `GARDEROBE_IMAGE`, `docker compose up -d --wait`.
2. If the new version changed the database, also restore the backup of step 1. Migrations only run forward. This applies to the step from 0.2.1 to a later version (`0011_languages`).

## Troubleshooting

| Sign | Cause and solution |
| --- | --- |
| `required variable … is missing a value: missing in .env` | A required value is missing. Take `.env` from the backup, create nothing new |
| `migrate` ends with an error | `docker compose logs migrate`. The database is rolled back. Enter the old version or fix the cause |
| `garderobe` stays unhealthy | `docker compose logs garderobe`. Often a key has the wrong format (the message gives the name, never the value) |
| Links in invitations point to the wrong address | `BETTER_AUTH_URL` must be exactly the address in the browser |
| No photos visible | Wrong `MEDIA_ENCRYPTION_KEY`. Enter the old one from the password manager and restart |
| `setup.sh` stops because of existing volumes | There was already an installation. Restore `.env` instead of creating a new one |
