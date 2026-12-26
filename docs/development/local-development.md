# Local development

## You need

- Node 24 or newer and pnpm 11 (`npm install -g pnpm@11.4.0`)
- Docker, for the local database and for some tests
- Git Bash or WSL on Windows for the shell scripts

## Start

```sh
git clone https://github.com/OutfitNoise/OUTFITNOISE.git
cd OUTFITNOISE
pnpm install
pnpm dev:env      # .env.local with random values, never overwrites an existing file
pnpm dev:db       # PostgreSQL in Docker, only reachable on this computer
pnpm migrate
pnpm seed         # 60 synthetic pieces, the password is in .data/demo/login.txt
pnpm dev          # http://localhost:3200
```

Sign in with the address `demo@garderobe.test`. To see the first setup instead, leave `pnpm seed` out and use the value of `SETUP_TOKEN` in `.env.local`.

`.env.local` and `.data/` are not in Git. After a pull that brings a new migration, run `pnpm migrate` again.

> **Data loss:** `docker compose -f compose.dev.yaml down --volumes` deletes the local development database.

## Check your change

```sh
pnpm ci:quick
```

It runs the format check, ESLint, the types, the code boundaries, languages, documents and the unit tests of the changed files. More in [Testing](testing.md).

## Work with an AI without cost

Start the simulated provider on the address of your computer in your network (replace it), and enter `AI_ALLOWED_PRIVATE_HOSTS=192.168.1.20:4010` in `.env.local`:

```sh
MOCK_PORT=4010 MOCK_HOST=192.168.1.20 npx tsx tests/support/mock-provider.ts
```

In the app, use the address `http://192.168.1.20:4010/v1`, any key, and the models `mock-vision` and `mock-text`.

## Take the screenshots again

After a visible change, for the READMEs and this documentation. It needs a finished image, see [Pipeline](ci-cd.md#run-it-locally), and Chromium (`npx playwright install chromium`). It takes about three minutes:

```sh
docker build -t garderobe:local .
pnpm seed --email screenshots@garderobe.test
GARDEROBE_IMAGE=garderobe:local pnpm screenshots
```

`pnpm screenshots screens` or `pnpm screenshots themes` takes only one part. All clothes are drawn, the person is invented, and the words of the AI come from the simulated provider. Look at the pictures before you commit them.

## Read before a change

| Change | Page |
| --- | --- |
| Everything | [AGENTS.md](../../AGENTS.md), the rules of the project, also for AI agents |
| Interface | [Design system](../design/design-system.md), [Themes](../design/themes.md), [Logo](../design/logo.md) |
| Texts | [Internationalization](internationalization.md) |
| Tables | [Database migrations](database-migrations.md) |
| Pipeline | [Pipeline](ci-cd.md) and [specification](ci-specification.md) |
