# Environment variables

The complete reference. `ci/check-docs.mjs` compares it with the code, `.env.example` and both Compose files, so a variable that is missing here makes the pipeline fail.

- **Where to enter a value.** Docker Compose: in `.env`, next to `docker-compose.yml`. Coolify: under **Environment Variables** of the service. Local development: in `.env.local`.
- **When it takes effect.** All values are read at the start. After a change, start again: `docker compose up -d --wait`, or **Redeploy** in Coolify. No variable is needed to build the image, and none may be passed as a build argument.
- **Format.** One `NAME=value` per line, without spaces around `=`. Docker Compose replaces `$` in a value: write `$$` for a real dollar sign, or put the value in single quotes.
- **Secret** means: it does not belong in Git, in a chat, in an issue or in a screenshot.

## What you have to enter

| Installation | You enter | The rest |
| --- | --- | --- |
| Docker Compose | Nothing by hand. `scripts/setup.sh` or `scripts\setup.ps1` gets the image and the address, and creates every secret once | Defaults |
| Coolify | `GARDEROBE_IMAGE`, and a domain for the service `garderobe` | Coolify creates all other required values and keeps them |
| Local development | Nothing. `pnpm dev:env` writes `.env.local` | Defaults |

## Required

Compose stops with the name of the variable if one of them is missing.

| Name | Purpose | Format, example | Secret | Coolify fills it from |
| --- | --- | --- | --- | --- |
| `GARDEROBE_IMAGE` | Image of the app and of the migration job | `ghcr.io/outfitnoise/outfitnoise:0.14.0` or `…@sha256:<digest>` | no | – (you enter it) |
| `BETTER_AUTH_URL` | Public address, exactly as in the browser. Decides about links, the origin check and secure cookies | URL without a path, `https://clothes.example.org` | no | `SERVICE_URL_GARDEROBE_3000` (your domain) |
| `BETTER_AUTH_SECRET` | Signs the sessions | At least 32 random characters | **yes** | `SERVICE_PASSWORD_64_AUTHSECRET` |
| `SETUP_TOKEN` | One-time code for the first account | Long random text | **yes** | `SERVICE_PASSWORD_64_SETUP` |
| `ENCRYPTION_KEY` | Encrypts the stored API keys and ChatGPT sign-ins | Base64 of exactly 32 bytes | **yes** | `SERVICE_REALBASE64_32_AIKEY` |
| `MEDIA_ENCRYPTION_KEY` | Encrypts the photos. Must not be the same as `ENCRYPTION_KEY` | Base64 of exactly 32 bytes | **yes** | `SERVICE_REALBASE64_32_MEDIAKEY` |
| `DB_PASSWORD` | Password of the role `garderobe_app` | Long random text | **yes** | `SERVICE_PASSWORD_64_APPDB` |
| `AUTH_DB_PASSWORD` | Password of the role `garderobe_auth` (accounts and sessions) | Long random text | **yes** | `SERVICE_PASSWORD_64_AUTHDB` |
| `POSTGRES_USER` | Administration account of the database. Only the database and the migration job get it, never the app | `garderobe_admin` | no | `SERVICE_USER_POSTGRES` |
| `POSTGRES_PASSWORD` | Its password | Long random text | **yes** | `SERVICE_PASSWORD_64_PGADMIN` |

### If you change or lose one

| Name | Effect of a new value |
| --- | --- |
| `BETTER_AUTH_URL` | Old invitation links point to the old address. People have to sign in again under the new one |
| `BETTER_AUTH_SECRET` | Everybody is signed out. No data is lost |
| `SETUP_TOKEN` | None, once the first account exists |
| `ENCRYPTION_KEY` | **Stored API keys and ChatGPT sign-ins become unreadable.** Everybody has to enter their key or sign in with ChatGPT again. A planned change: [Encryption keys](encryption.md) |
| `MEDIA_ENCRYPTION_KEY` | **All photos become unreadable** until the old value is back |
| `DB_PASSWORD`, `AUTH_DB_PASSWORD` | The migration job sets the new passwords at the next start |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | PostgreSQL uses them only when it creates an empty volume. A later change here locks out the migration job. Change it in the database first |

### Create values safely

`scripts/setup.sh` and Coolify do this for you. By hand, on your own computer (Git Bash or WSL on Windows):

```sh
openssl rand -base64 32   # ENCRYPTION_KEY, and a second one for MEDIA_ENCRYPTION_KEY
openssl rand -hex 32      # BETTER_AUTH_SECRET, SETUP_TOKEN and the passwords
```

Never use a value from an example, from this page or from a website that generates passwords.

## Optional

| Name | Purpose | Type, valid values | Default | Secret |
| --- | --- | --- | --- | --- |
| `GARDEROBE_BIND` | Address on the host. Only Docker Compose | IP address. `0.0.0.0` opens the app to the network | `127.0.0.1` | no |
| `GARDEROBE_PORT` | Port on the host. Only Docker Compose | 1 to 65535 | `3000` | no |
| `TZ` | Time zone of the container. Each person sets their own time zone in the app, this value does not replace it | Name such as `Europe/Berlin` | `Europe/Berlin` | no |
| `MEDIA_QUOTA_MB` | Storage for photos per person | Whole number, MB | `2048` | no |
| `UPDATE_CHECK` | Whether the server asks GitHub for a newer version, see [Updates](../deployment/updates.md) | `true` or `false` | `true` | no |
| `SMTP_URL` | Mail server for the password link. Works only together with `MAIL_FROM` | `smtps://user:password@mail.example.org:465` | empty: no mails | **yes** |
| `MAIL_FROM` | Sender of these mails | `OUTFITNOISE <clothes@example.org>` | empty | no |
| `AI_ALLOWED_PRIVATE_HOSTS` | AI servers in your own network that people may use | `host`, `host:port` or `[ipv6]:port`, separated by commas: `ollama:11434` | empty: public HTTPS addresses only | no |
| `DEFAULT_AI_ENABLED` | Offers one AI provider to everybody | Exactly `true`, everything else means off | `false` | no |
| `DEFAULT_AI_BASE_URL` | Its address. Required if the offer is on | `https://api.openai.com/v1` | empty | no |
| `DEFAULT_AI_API_KEY` | Its key. You pay for everybody who uses the offer | Key of the provider | empty | **yes** |
| `DEFAULT_AI_VISION_MODEL` | Model for pictures | Name as the provider writes it | empty | no |
| `DEFAULT_AI_TEXT_MODEL` | Model for text | Name as the provider writes it | empty | no |

- Special characters in the user name or password of `SMTP_URL` have to be URL-encoded, for example `%40` for `@`.
- What the offer of the operator means for people: [AI providers](ai-providers.md#one-provider-for-everybody).
- There is no variable for the background removal model. Each person enters it in the settings.

## Advanced: key change

Only for a planned key change, see [Encryption keys](encryption.md). Otherwise leave them alone.

| Name | Purpose | Valid values | Default | Secret |
| --- | --- | --- | --- | --- |
| `ENCRYPTION_KEY_VERSION` | Number of the current key | Whole number, one higher with each change | `1` | no |
| `ENCRYPTION_KEY_PREVIOUS` | The key before | `1:<base64 of 32 bytes>` | empty | **yes** |
| `MEDIA_ENCRYPTION_KEY_VERSION` | Number of the current photo key | As above | `1` | no |
| `MEDIA_ENCRYPTION_KEY_PREVIOUS` | The photo key before | As above | empty | **yes** |

## Set by the Compose files

You do not enter these in a server installation. The Compose files give them fixed values. In local development they are in `.env.local`.

| Name | Purpose | Value in the container |
| --- | --- | --- |
| `NODE_ENV` | Production mode | `production` |
| `HOSTNAME`, `PORT` | Where the server listens inside the container | `0.0.0.0`, `3000` |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | Database | `postgresql`, `5432`, `garderobe` |
| `DB_USER`, `AUTH_DB_USER` | The two roles of the app | `garderobe_app`, `garderobe_auth` |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Administration account, **only in the job `migrate`** | From `POSTGRES_USER`, `POSTGRES_PASSWORD` |
| `MEDIA_ROOT` | Folder of the encrypted photos | `/data/media` (volume) |
| `APP_VERSION` | Version that the settings show. Part of the image, set with `--build-arg APP_VERSION=…` | Version of the release |
| `POSTGRES_DB`, `POSTGRES_INITDB_ARGS` | First start of the database | `garderobe`, SCRAM passwords |

## Known to the app, not passed on by the Compose files

If you enter them in `.env` or in Coolify, **nothing happens**, because `docker-compose.yml` and `docker-compose.coolify.yml` do not hand them to the container. To use one, add it to `environment` of the service `garderobe`, with Docker Compose best in your own `compose.override.yaml`.

| Name | Purpose | Default |
| --- | --- | --- |
| `WEATHER_URL` | Weather service with the interface of Open-Meteo | `https://api.open-meteo.com` |
| `WEATHER_ARCHIVE_URL` | Weather of past days with the interface of the archive of Open-Meteo, for trips that no forecast covers yet | `https://archive-api.open-meteo.com` |
| `GEOCODING_URL` | Place search with the interface of [Photon](https://github.com/komoot/photon) | `https://photon.komoot.io` |
| `CHATGPT_AUTH_URL` | Sign-in with a ChatGPT plan. Only for tests | `https://auth.openai.com` |
| `CHATGPT_API_URL` | Requests with a ChatGPT plan. Only for tests | `https://api.openai.com/v1` |
| `OPENROUTER_URL` | Sign-in at OpenRouter. Only for tests | `https://openrouter.ai` |
| `DB_POOL_MAX` | Maximum number of connections to the database per role | `10` |
| `BG_REMOVAL_URL` | Reserved for a later service, has no effect | empty |
| `MIGRATIONS_DIR` | Folder of the migrations for `scripts/migrate.mjs` | `db/migrations` |

## Development, tests and pipeline

They have no meaning on a server.

| Name | Used by | Purpose |
| --- | --- | --- |
| `APP_PORT` | `pnpm dev:env` | Port in the new `.env.local`, default `3200` |
| `E2E_PORT` | Browser jobs | A second test installation at the same time |
| `KEEP_STACK`, `REUSE`, `RUNS` | Browser and speed tests | Keep or reuse the test installation, number of runs |
| `PROPERTY_RUNS` | Unit tests | Number of random cases |
| `CI`, `CI_BASE`, `CI_EXTENDED`, `PR_TITLE`, `REFERENCE`, `VERSION`, `IMAGE_VERSION` | `ci/*.mjs` | Set by the workflows |
| `OUTFITNOISE_ATTEST` | `publish.yml` | Optional variable in GitHub, see [CI and CD](../development/ci-cd.md) |
