# Installation with Docker Compose

For your own server without Coolify. The basis is `docker-compose.yml`. For Coolify, read [coolify.md](coolify.md). Both files describe the same installation with the same image. `ci/compose-check.mjs` checks this at every change.

## What you need

- Docker with Compose v2 (`docker compose version`).
- An image of OUTFITNOISE with a fixed version or digest, for example `ghcr.io/outfitnoise/outfitnoise:0.16.0`. The newest version is on the [release page](https://github.com/OutfitNoise/OUTFITNOISE/releases).
- The files of this repository. You need `docker-compose.yml`, `scripts/` and `ops/`:

  ```sh
  git clone https://github.com/OutfitNoise/OUTFITNOISE.git
  cd OUTFITNOISE
  ```
- Only if the image is not public for you: once `docker login ghcr.io` with a token that has only `read:packages`.

## First setup

In the folder with `docker-compose.yml`. Replace the address with yours. To try it on this computer, leave `--url` out and open `http://localhost:3000`:

```sh
sh scripts/setup.sh --image ghcr.io/outfitnoise/outfitnoise:0.16.0 --url https://clothes.example.org
docker compose up -d --wait
```

On Windows (PowerShell 5.1 or 7):

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/outfitnoise/outfitnoise:0.16.0 -Url https://clothes.example.org
docker compose up -d --wait
```

The script creates `.env`, and only if there is none yet:

- Every secret comes from the random generator of the system: 32 bytes, as 64 hex characters or as Base64 for the two keys. There are no default passwords.
- Only you can read the file (Linux and macOS: mode 600, Windows: only you, SYSTEM and administrators).
- It prints no value on the screen.
- If `.env` already exists, it changes nothing. If a required value is missing in it, the script stops and also changes nothing.
- If volumes of this installation exist but no `.env`, it stops. Then the old keys are missing. Restore `.env` from the backup.

It never creates new keys or database passwords for an existing installation, also not in a second run.

| Option | Default | Meaning |
| --- | --- | --- |
| `--image` / `-Image` | required | Image with version or digest |
| `--url` / `-Url` | `http://localhost:<port>` | Address where people open the app, without a path |
| `--port` / `-Port` | `3000` | Port on the host |
| `--dir` / `-Dir` | Folder above `scripts` | Place of `.env` |

Go on with the [first setup](../getting-started/first-setup.md).

## Change a setting

Edit `.env`, then start again:

```sh
docker compose up -d --wait
```

All variables with examples: [Environment variables](../configuration/environment-variables.md). If a required value is missing or empty, Compose starts no container and gives the name. For your own additions to the services use a file `compose.override.yaml`, Docker Compose reads it by itself. Then an update of `docker-compose.yml` does not overwrite them.

## Operation

| Task | Page |
| --- | --- |
| HTTPS, home network | [Reverse proxy](reverse-proxy.md) |
| New version, or back to the old one | [Updates and rollback](updates.md) |
| Backup, restore, another server | [Backups](../administration/backups.md) |
| Something does not work | [Troubleshooting](../troubleshooting.md) |
