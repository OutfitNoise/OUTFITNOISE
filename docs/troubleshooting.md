# Troubleshooting

## First look

Docker Compose, in the folder with `docker-compose.yml`:

```sh
docker compose ps -a
docker compose logs --tail 100 garderobe
docker compose logs --tail 100 migrate
```

Coolify: **Logs** of the service. `migrate` runs once and then has the state "exited", this is right.

The app writes no keys, no photos and no words of people into its log. Nevertheless, read a log before you publish it in an issue: it can contain your domain.

## Installation and start

| Sign | Cause and solution |
| --- | --- |
| `required variable … is missing a value` | A required value is missing. For an existing installation, take it from your backup and do **not** create a new one |
| `setup.sh` stops because of existing volumes | An installation ran here before. Restore its `.env` |
| `unauthorized` or `denied` when the image is loaded | The image is not public for you, see [Installation](getting-started/installation.md#the-image) |
| `no matching manifest for linux/arm64` | Only `linux/amd64` is published |
| `migrate` ends with an error | Read its log. The database is rolled back. Enter the old version or solve the cause |
| `password authentication failed` in `migrate` | `POSTGRES_PASSWORD` does not match the existing volume. Enter the old value |
| `garderobe` stays unhealthy | Read its log. `must be base64 for exactly 32 bytes` names a key with the wrong format |
| The port is in use | Set another `GARDEROBE_PORT` |

## Address and sign-in

| Sign | Cause and solution |
| --- | --- |
| Sign-in or saving is refused | The address in the browser fits neither the header `Host` that the proxy sends nor `BETTER_AUTH_URL`. Let the proxy pass on `Host`, and check `https`, the subdomain and the port of `BETTER_AUTH_URL` |
| You sign in and land on the sign-in page again | `BETTER_AUTH_URL` starts with `https://`, but you opened the app without HTTPS. The browser does not keep the cookie then |
| Links in invitations or emails are wrong | `BETTER_AUTH_URL` is not exactly the address in the browser |
| `502` or `504` of the proxy | Is `garderobe` healthy? Does the proxy point to the right port? See [Reverse proxy](deployment/reverse-proxy.md) |
| The setup code is refused | It works only for the first account. Everybody else needs an invitation |
| No mail arrives | See [Users](administration/users.md#reset-a-password-by-email) |
| Too many attempts for everybody at once | The proxy does not send the address of the visitor, so all people count as one |

## Photos

| Sign | Cause and solution |
| --- | --- |
| No photos are visible | Wrong `MEDIA_ENCRYPTION_KEY`. Enter the old value and start again. No file was changed |
| The upload stops | The proxy allows only small uploads, or the storage limit is reached (`MEDIA_QUOTA_MB`) |
| The camera does not open | The address has no HTTPS |

## AI

See [AI providers](configuration/ai-providers.md#problems).

## Update

See [Updates and rollback](deployment/updates.md).

## Ask for help

Open an [issue](https://github.com/OutfitNoise/OUTFITNOISE/issues/new/choose). Name the version, Docker Compose or Coolify, what you did and what happened. **Never** add `.env`, keys, passwords, setup codes, invitation links or photos of people.
