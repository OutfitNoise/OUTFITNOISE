# Installation with Coolify

The basis is `docker-compose.coolify.yml` as **Services → Docker Compose Empty**. Without Coolify, use [docker-compose.md](docker-compose.md). Both files describe the same installation with the same image. `ci/compose-check.mjs` checks this at every change.

## First setup

1. In Coolify, choose **Services → Docker Compose Empty** and paste the content of `docker-compose.coolify.yml`.
2. Set `GARDEROBE_IMAGE` to your image. We recommend `ghcr.io/outfitnoise/outfitnoise:latest`, the newest stable version. A fixed version such as `ghcr.io/outfitnoise/outfitnoise:0.9.0` or a digest (`…@sha256:…`) works too. Only if the image is not public for you: once `docker login ghcr.io` on the server with a token that has only `read:packages`.
3. Give an HTTPS domain to the service `garderobe` only. The database gets no port.
4. **Deploy**. The job `migrate` sets up roles and tables and stops. After that, `garderobe` becomes healthy.
5. Look up `SERVICE_PASSWORD_64_SETUP` in the environment variables, open the domain and create the first account with it. The code works once. You can choose the language at the top of the page.
6. **Immediately** copy `SERVICE_REALBASE64_32_AIKEY` and `SERVICE_REALBASE64_32_MEDIAKEY` into your password manager. Without them, API keys and photos are lost, even with a backup.

Go on with the [first setup](../getting-started/first-setup.md).

## Variables

Coolify creates all secrets itself at the first deployment (magic variables) and keeps them at every later one. You enter only `GARDEROBE_IMAGE`.

| Coolify | In the app | Content |
| --- | --- | --- |
| `SERVICE_URL_GARDEROBE_3000` | `BETTER_AUTH_URL` | Address from the domain |
| `SERVICE_PASSWORD_64_AUTHSECRET` | `BETTER_AUTH_SECRET` | Signs sessions |
| `SERVICE_PASSWORD_64_SETUP` | `SETUP_TOKEN` | One-time code for the first account |
| `SERVICE_REALBASE64_32_AIKEY` | `ENCRYPTION_KEY` | Key for API keys |
| `SERVICE_REALBASE64_32_MEDIAKEY` | `MEDIA_ENCRYPTION_KEY` | Key for photos |
| `SERVICE_PASSWORD_64_APPDB`, `SERVICE_PASSWORD_64_AUTHDB` | `DB_PASSWORD`, `AUTH_DB_PASSWORD` | Roles of the app |
| `SERVICE_USER_POSTGRES`, `SERVICE_PASSWORD_64_PGADMIN` | `POSTGRES_USER`, `POSTGRES_PASSWORD` | Administration account, only database and migration job |

The binding assignment is in `ci/compose-check.mjs` (`CONTRACT`). Enter optional values such as `SMTP_URL` or `AI_ALLOWED_PRIVATE_HOSTS` in the environment variables of Coolify, as described in [Environment variables](../configuration/environment-variables.md).

## The file got a new name

Until December 2026 the template was called `compose.coolify.yaml`, now it is `docker-compose.coolify.yml`. The content is the same: the same services, volumes, roles and variables.

- **Content pasted (Docker Compose Empty):** do nothing. Coolify does not know the file name.
- **Coolify reads the file from the Git repository:** change the path in the settings of the service to `docker-compose.coolify.yml`. Project, volumes and variables stay, and no new keys are created.

## Backup and restore

See [Backups](../administration/backups.md). The names of the containers come from Coolify. The database backup of Coolify does not contain the photos. For a restore on a new server, set `SERVICE_REALBASE64_32_AIKEY`, `SERVICE_REALBASE64_32_MEDIAKEY` and the version variables to the **old values** before the first start. Database passwords may be new.

## Update and rollback

See [Updates and rollback](updates.md): backup, then **Restart (pull latest)** in the menu next to **Restart**. If you use a fixed version or digest, enter the new one in `GARDEROBE_IMAGE` before that.

A release can do the update automatically if you switch it on in GitHub, see [ci-cd.md](../development/release-process.md#deploying-to-coolify). Without this setting, the pipeline changes nothing in your Coolify. Switch off automatic deployments of Coolify on Git pushes for this service. Otherwise Coolify starts untested versions.

## `exclude_from_hc`

`exclude_from_hc: true` in the job `migrate` comes from the Coolify template. The job stops after the migrations and must not decide the health of the service. We did not find the option in the Coolify documentation. If Coolify shows the service as unhealthy although the app runs, this is the first suspect. The standard Compose file does not need the option.

## Troubleshooting

| Sign | Cause and solution |
| --- | --- |
| Links in invitations or emails are wrong | Check `BETTER_AUTH_URL` in the running app: exactly the address in the browser, without `:3000`. Coolify derives it from the domain |
| `migrate` ends with an error | Logs of the job in Coolify. The database is rolled back. Enter the old version |
| No photos visible | Wrong photo key. Enter the old value from the password manager, redeploy |
| The image cannot be loaded | On the server, `docker login ghcr.io` with a token with `read:packages` |

The pipeline does not test this file on a real Coolify instance. The smoke test checks a copy without Coolify locally (see [ci-cd.md](../development/ci-cd.md)). The operator of the project uses it on a real instance and reported successful updates up to 0.5.1 in December 2026.
