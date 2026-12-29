# Architecture

One Next.js application and one PostgreSQL database. There is no other service: no message queue, no cache, no own AI.

```mermaid
flowchart LR
  browser["Browser or installed app"] -->|HTTPS| proxy["Reverse proxy"]
  proxy --> app["garderobe (Next.js)"]
  app -->|"garderobe_app, garderobe_auth"| db[("PostgreSQL 16")]
  app --> media[("Encrypted photos")]
  migrate["migrate (runs once)"] --> db
  app -.->|optional| ai["AI provider of the person"]
  app -.->|optional| weather["Open-Meteo"]
  app -.->|optional| places["Photon (place search)"]
  app -.->|optional| shop["Shop pages"]
  app -.->|optional| mail["Mail server"]
```

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Drizzle, Better Auth, use-intl.

## Folders

| Folder | Task |
| --- | --- |
| `app/(app)` | Pages after sign-in. The addresses are German (`/schrank`) and the same in every language |
| `app/(auth)`, `app/(flow)` | Sign-in and invitation, setup and style questions |
| `app/actions` | Server Actions: every change that a page makes |
| `app/api` | Routes for uploads, pictures, AI requests, export and health |
| `components` | Interface. Knows no theme names and no fixed texts |
| `lib/domain` | Rules without database and network: selection of outfits, comparison of pieces, style profile |
| `lib/server` | Reads and writes for the current person |
| `lib/ai` | Provider, prompts, schemas, limits, check of addresses. `chatgpt.ts` signs in with a ChatGPT plan and renews the access, `chatgpt-wire.ts` translates between the requests of the app and `/responses` of OpenAI. `openrouter.ts` gets a key through the sign-in at OpenRouter, `attempt.ts` seals what the browser keeps during both sign-ins |
| `lib/auth`, `lib/crypto`, `lib/db`, `lib/media`, `lib/shop` | Accounts, encryption, database, photos, shop pages |
| `i18n`, `messages` | Languages, see [Internationalization](internationalization.md) |
| `themes` | Themes, see [Themes](../design/themes.md) |
| `sw` | Service worker. Its cache holds only the offline page and static files, never private data. It also receives what other apps share: photos and links wait in memory, at most two minutes, until the page fetches them once |
| `db/migrations` | SQL, see [Database migrations](database-migrations.md) |
| `scripts` | Start of the development, migration, setup, password reset |
| `ops` | Backup, restore, local test installation |
| `ci` | Every job of the [pipeline](ci-cd.md) |
| `demo` | Drawn wardrobe and the screenshots |
| `tests` | See [Testing](testing.md) |

## Rules that hold everything together

- **One way to the data of a person.** `withUserTransaction` takes the id from the verified session and sets it for the transaction. Row level security in PostgreSQL then shows only the rows of this person, also if a query forgets the condition.
- **The AI only suggests.** Each answer is checked against a schema and against the database. Pieces that do not exist, are foreign or not available are removed before anybody sees them.
- **Every address is checked** in `lib/ai/address-policy.ts` and `lib/ai/safe-fetch.ts` before the server calls it, also after a redirect.
- **Stored values are ids**, not words of a language. The words are in `messages/`.
- **Photos are encrypted before they are written**, and a route that checks the session delivers them. They never pass a shared cache.
- **The app starts only with valid keys** (`instrumentation.ts`, `lib/env.ts`).

## Way of an outfit

1. `lib/server/day-context.ts` collects available pieces, weather, occasion, profile and feedback.
2. If the person switched it on, `lib/server/ai-looks.ts` asks their provider once per day and keeps the answer. With permission, `lib/server/piece-sheets.ts` adds numbered contact sheets of the pieces. Otherwise `lib/domain/rules.ts` and `lib/domain/score.ts` choose.
3. `lib/server/day-view.ts` builds what Today shows, with the pieces for a swap. `lib/domain/flat-lay.ts` decides where each piece lies in the picture of a look.
