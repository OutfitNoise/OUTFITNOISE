# OUTFITNOISE

🌐 **English** | [Deutsch](./README.de.md)

## Introduction

Your wardrobe as a private web app: take photos of your own clothes, see a finished outfit in the morning, swap a piece, go. It runs on your own server, for you and the people you invite. AI is optional, the outfit selection works without it.

The interface speaks English and German. Each person chooses their own language, before sign-in or later in the settings.

The technical name of the project is still `garderobe` (image, database, environment variables), so that existing installations keep running.

## Features

- **Today:** one look and two alternatives that fit the weather, the occasion and what is clean and at home. Swap one piece, everything else stays.
- **Closet:** photos, categories, search, filters, favourites, statistics.
- **Outfits:** put looks together yourself, save them, plan tomorrow.
- **Outfit rating:** Noise AI looks at a photo of you and names the changes with the most effect.
- **Noise AI:** a conversation about looks from your own pieces.
- **Style DNA and memory:** what you like, and what the app learned from your feedback. You can see, change and delete all of it.
- **Product discovery:** fill in a piece from a shop link or an online search.
- **Installable app (PWA)** for phone and desktop, with a page for the time without a connection.
- **Invitation-only accounts**, separated in the database.

## Screenshots

| Today | Closet | Noise AI | Outfit rating |
| --- | --- | --- | --- |
| ![Today with a look](tests/e2e/__screenshots__/visual-phone-en/heute.png) | ![Closet with pieces](tests/e2e/__screenshots__/visual-phone-en/closet.png) | ![Noise AI](tests/e2e/__screenshots__/visual-phone-en/noise-ai.png) | ![Outfit rating](tests/e2e/__screenshots__/visual-phone-en/outfitbewertung.png) |

The pictures come from the automatic tests and show synthetic clothes.

## AI capabilities

All of this is optional and uses your own AI provider. Answers come in the language that you chose.

| Function | Needs | What happens |
| --- | --- | --- |
| Recognise one piece | Vision model | Suggests category, colour, pattern, material, brand and lettering. You confirm |
| Read an outfit photo | Vision model | One request per photo. You decide for each piece: new, already there, or leave out |
| Rate an outfit | Vision model | First impression, grades, the best changes, and the pieces in the photo |
| Wardrobe Check | Vision model | Compares the pieces in a photo with your closet. At most one more request, only for uncertain pieces |
| Talk to Noise AI | Text model | Suggest a look, swap pieces, talk about a rating |
| Outfits for today and tomorrow | Text model | Puts together up to three looks from your available pieces, by your style profile, memory, feedback, weather and occasion |
| Learn from pictures | Vision model | Suggests entries for Style DNA from up to six pictures |
| Search for products online | Text model with tools, OpenAI or OpenRouter | Finds the product page of a piece that you own |
| Remove background | Image model, OpenAI or OpenRouter | Only if the server cannot do it without AI |

- **Outfits for today and tomorrow** need one request per day, and one more after a change of occasion, weather, note or fixed piece, or with **New suggestions**. The app keeps the looks for the day. If the provider does not answer, you see the reason, and you can ask for a look without AI. You switch this on or off under Settings → AI provider. Without it, the rules of the app choose the looks.
- When you swap one piece, the app offers the replacements itself, without a request.
- The server removes every suggested piece that is not yours, does not exist, or is not available at the moment.
- **Keep** fixes a piece in the conversation. The server refuses every suggestion that leaves it out.
- Memory suggestions and brands from a conversation count only after you agree.
- An invalid answer is corrected once with a second request. The app keeps the last 200 messages. **Start over** deletes the conversation. The limit is 60 messages per hour and 250 per day.
- The usage is under Settings → AI provider, counted in tokens as the provider reports them.
- The thresholds of the Wardrobe Check (0.92 certain, 0.70 possible) are in `lib/domain/recognize.ts`. They are initial values, not yet tested with real photos.

The quality of the answers with a real model is not yet tested systematically. See [docs/STATUS.md](docs/STATUS.md).

## Supported AI providers

Any provider with an OpenAI-compatible interface. The settings offer the addresses of these providers:

| Provider | Address | Online search and AI background removal |
| --- | --- | --- |
| OpenAI | `https://api.openai.com/v1` | Yes |
| OpenRouter | `https://openrouter.ai/api/v1` | Yes |
| Groq | `https://api.groq.com/openai/v1` | No |
| Mistral | `https://api.mistral.ai/v1` | No |
| Ollama | `http://ollama:11434/v1` | No |
| LM Studio | `http://lmstudio:1234/v1` | No |

Which functions work depends on the model. The provider can charge you.

## Bring your own API key

Each person enters their own provider, key and models under Settings → AI provider. **Load models** gets the list of the provider, and you choose the models from a list or type another name. The key is encrypted and bound to the person **and** the address. A new address discards it. The browser never gets the key back, only its last four characters.

For an AI server in your own network, the operator allows the address with `AI_ALLOWED_PRIVATE_HOSTS=host:port`. Without this, only public HTTPS addresses are possible. The operator can also offer one provider to everybody (`DEFAULT_AI_*`). Each person switches it on themselves and sees where their data goes.

## Invitation-only registration

There is no open registration. The first account needs the setup code of the installation. After that:

Settings → Invitations → choose the language of the invitation → **Create link**. The link is valid for seven days, works once, and is only visible directly after you create it. Invited people see nothing of yours.

## Personal style profiles

After the first sign-in, a short setup asks for the language, the design and your own AI provider (optional). Then OUTFITNOISE asks in ten steps about style, colours, fit and daily life. Each step says what it changes, and each question says if one or several answers count. The fit of the upper and of the lower body are separate questions. Everything is optional, **Later** remembers the position. The result is under **Settings → Style DNA**, and you can change each entry.

- **Without an AI provider**, or when its outfits are switched off, styles, colours, patterns, materials, garments, contrast, feeling for warmth and your way to work affect the suggestions.
- **The AI provider** gets the profile only for ratings, conversations and the outfits for today and tomorrow. Sizes, age, gender and everything about the body stay on the server until the person shares them. The name is never sent.
- **Noise AI Memory** keeps sentences, with an end date if you want, and shows what the app learned from feedback. You can switch off, delete and reset all of it. Feedback that you gave once counts half and fades with a half-life of half a year, until you confirm it.
- **Learn from pictures** (under Style DNA) reads up to six favourite outfits, inspiration pictures or mood boards. The browser puts them on one sheet, smaller and without metadata, and the sheet goes to your provider in one request. OUTFITNOISE does not store the pictures. It takes over only what you select.

The questions are in one place, `lib/domain/style-questions.ts`.

## Smart wardrobe management

- **Add → photo:** a photo and the category are enough for one piece.
- **Add → All pieces from an outfit photo:** nothing is stored before you save, and after that only the crop with the piece.
- **Before you save and afterwards** you can change everything the AI read: name, category, type, brand, size, fit, material, pattern, tags and notes. The base colour of the fabric, further fabric colours and the colours of a print are separate, each with a list and a free colour picker. Your notes stay in the app and never go to the AI. For a single photo, **Enter details first** opens the same fields before the upload.
- **Remove background:** the server removes a plain background, for example in shop pictures, itself, without AI and without cost. For other photos, an image model of your provider can help. For this, enter a "Model for background removal" that creates transparent pictures. Such a picture costs much more than an analysis and can take two minutes. The limit is 15 per hour and 40 per day.
- You see before and after side by side, and nothing is stored without your yes. AI can change details, so such pictures are marked. Your photo stays: **Show original photo** brings it back.

## Outfit ratings

You choose an occasion or describe your own, for example "Metalcore concert", and can add what else matters, for example people, place or dress code. An outfit photo goes to your provider with profile, memory, learned preferences, weather, occasion, last looks and a selection of available pieces. You get a first impression, grades, the changes with the most effect, and the pieces in the photo.

The **Wardrobe Check** compares these pieces with the closet by colour, type, pattern, brand and fit. It assigns a piece automatically only if you confirmed it once before and no similar piece is close to it. In all other cases OUTFITNOISE asks. Nothing gets into the closet unless you save it.

## Product discovery

**From a shop link** (Add → "Piece from a shop link", or "Get data from the shop" on a piece). It works without AI and is free. OUTFITNOISE reads name, brand, material, colour, article number, the price in euros and up to seven pictures from the product page. If there are several colours, you choose yours. On an existing piece, the shop fills only gaps. If the product is already in the closet, the app says so before you save.

The shop price is shown with its date. Only what you enter yourself counts as the purchase price, and you also enter your size yourself. Size and shop data go to no AI provider. Only the search words of the online search can contain lettering and article number, and you see them first. Some shops block the request. Then the link stays, and you choose a picture yourself. Shop pictures are usually protected by copyright: keep them in your closet and do not pass them on.

**Online search** finds the product page of a piece that you already own.

- You start each search yourself. Only the words in the search field are sent, no photo.
- Your server opens each page itself, and results that do not exist are removed. If a shop blocks the request, the result stays only if the search tool named the page.
- If there is a photo, your vision model then compares up to five shop pictures with it. This is a second request. Nothing is selected automatically.
- Cost: up to three web searches per click, in addition to the tokens. Prices: [OpenAI](https://developers.openai.com/api/docs/pricing), [OpenRouter](https://openrouter.ai/docs/guides/features/server-tools/web-search). The same search shows the stored result for one week. The limit is 20 searches per hour and 60 per day.
- A search can take more than one minute. A proxy in front of the server should wait at least 180 seconds.
- For an outfit photo, one action searches for all new pieces, at most two at the same time. The app shows the number of pieces and the maximum number of searches first. You can stop it.

Search words and results stay in your database for 90 days, are part of the export, and disappear with the piece or the account. To switch it off: Settings → "Offer online search".

## Privacy and data handling

What can leave your server:

| Recipient | What | When |
| --- | --- | --- |
| Open-Meteo | Coordinates rounded to about 1 km, search text of the place search | Only with a selected place |
| Your AI provider | Photo of a piece (also for background removal, if you ask for it), outfit photo, rating photo with your words about the occasion, inspiration sheet, description of available pieces, occasion, note and weather, style profile, memory, feedback and recently worn looks, chat messages, search words and region of the online search, your language. Never name, email address or place | Only if you set it up |
| A shop | Request for the page and picture whose link you enter or that an online search found. The shop sees the address of your server, not you | Only if you have the page read or search online |
| Your mail server | Address and link | Only with SMTP |

- **Download my data** (Settings → Account) gives a JSON file without photos and without the API key.
- Photos and API keys are encrypted on the disk.
- The app has no tracking and loads no fonts or scripts from other servers.
- What you write, and earlier answers of Noise AI, keep their language. OUTFITNOISE sends nothing to a translation service.

## Self-hosting

Two equal ways with the same image:

| Way | File | Guide |
| --- | --- | --- |
| Docker Compose, no platform | `docker-compose.yml` | [docs/installation-docker-compose.md](docs/installation-docker-compose.md) |
| Coolify | `docker-compose.coolify.yml` | [docs/installation-coolify.md](docs/installation-coolify.md) |

Both start three services: `postgresql` (PostgreSQL 16, internal only), `migrate` (runs once and stops) and `garderobe` (the app). Images are published as `ghcr.io/<account>/<repository>:1.2.3` with a digest. In operation use a fixed version or the digest, not `:latest`. How an image is made and published: [docs/ci.md](docs/ci.md).

To build an image by hand (only to try it, not tested by the pipeline):

```sh
docker build -t garderobe:0.1.0 .
```

It needs no build arguments and contains no secrets. All fonts are part of the project, so the build loads none from the internet.

## System requirements

- A server with Docker and Compose v2, or with Coolify.
- `linux/amd64`. Other platforms, for example `arm64`, are not tested and not published.
- HTTPS for the public address. Without it, camera and installation as an app do not work in many browsers.
- For a private image, once `docker login ghcr.io` with a token that has only `read:packages`.

## Docker Compose installation

In the folder with `docker-compose.yml`:

```sh
sh scripts/setup.sh --image ghcr.io/<account>/outfitnoise:1.2.3 --url https://clothes.example.org
docker compose up -d --wait
```

On Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1 -Image ghcr.io/<account>/outfitnoise:1.2.3 -Url https://clothes.example.org
docker compose up -d --wait
```

The script creates `.env` with random secrets, once. It never overwrites an existing file and never creates new keys for an existing installation. By default the app listens only on `127.0.0.1:3000`, for a reverse proxy with HTTPS. All options, the proxy and operation in a home network: [docs/installation-docker-compose.md](docs/installation-docker-compose.md).

## Coolify installation

1. **Services → Docker Compose Empty**, paste the content of `docker-compose.coolify.yml`.
2. Set `GARDEROBE_IMAGE` to your image with version or digest.
3. Give an HTTPS domain to the service `garderobe` only.
4. **Deploy**. Coolify creates all secrets itself (`SERVICE_*`) and keeps them in later deployments.

Details and the assignment of all variables: [docs/installation-coolify.md](docs/installation-coolify.md).

## Initial administrator setup

1. Open the address of the installation and choose the language.
2. Enter the setup code. Docker Compose: `SETUP_TOKEN` in `.env`. Coolify: `SERVICE_PASSWORD_64_SETUP`. It works exactly once.
3. **Immediately after that**, copy the two keys into your password manager. Without them, API keys and photos are lost, even with a backup.

| Key for | Docker Compose | Coolify |
| --- | --- | --- |
| API keys | `ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_AIKEY` |
| Photos | `MEDIA_ENCRYPTION_KEY` | `SERVICE_REALBASE64_32_MEDIAKEY` |

## Environment variables

| Name | Required | Content |
| --- | --- | --- |
| `GARDEROBE_IMAGE` | yes | Image with version or digest |
| `BETTER_AUTH_URL` | yes | Public address, exactly as in the browser |
| `BETTER_AUTH_SECRET` | yes | Signs sessions |
| `SETUP_TOKEN` | yes | One-time code for the first account |
| `ENCRYPTION_KEY`, `MEDIA_ENCRYPTION_KEY` | yes | Base64 for 32 bytes each |
| `DB_PASSWORD`, `AUTH_DB_PASSWORD` | yes | Passwords of the two database roles of the app |
| `POSTGRES_USER`, `POSTGRES_PASSWORD` | yes | Administration of the database, only for database and migration |
| `GARDEROBE_BIND`, `GARDEROBE_PORT` | no | Address and port on the host, only Docker Compose |
| `ENCRYPTION_KEY_VERSION`, `ENCRYPTION_KEY_PREVIOUS` | no | Only for a key change |
| `MEDIA_ENCRYPTION_KEY_VERSION`, `MEDIA_ENCRYPTION_KEY_PREVIOUS` | no | Only for a key change |
| `SMTP_URL`, `MAIL_FROM` | no | Mail server for password links |
| `AI_ALLOWED_PRIVATE_HOSTS` | no | Allowed AI servers in your own network, `host:port` |
| `DEFAULT_AI_ENABLED`, `DEFAULT_AI_BASE_URL`, `DEFAULT_AI_API_KEY`, `DEFAULT_AI_VISION_MODEL`, `DEFAULT_AI_TEXT_MODEL` | no | Provider that the operator offers to everybody |
| `WEATHER_URL`, `GEOCODING_URL` | no | Another weather source with the interface of Open-Meteo |
| `MEDIA_QUOTA_MB` | no | Storage limit per person |

With Coolify you set only `GARDEROBE_IMAGE`, all other required values come from Coolify. `.env.example` describes each value.

## Configuration

**Language and formats.** Each person sets language, region, time zone, measures, temperature, date and time under Settings. Prices are always in euros and are never converted. How translations work and how to add a language: [docs/INTERNATIONALIZATION.md](docs/INTERNATIONALIZATION.md).

**Appearance.** Each person chooses one of six designs (NOISE, BLUSH, VOGUE, PURE, EARTH, CHROME) in light, in dark or like the device, during the setup or later under Settings → Appearance. The choice has no influence on recommendations. How designs work and how to add one: [THEMES.md](THEMES.md).

**Email.** With `SMTP_URL` (`smtps://user:password@mail.example.org:465`) and `MAIL_FROM`, the app sends a link to reset the password, in the language of the recipient. Without SMTP you set the password on the server:

```sh
docker exec -it <web-container> node /app/scripts/reset-password.mjs person@example.org
```

The input stays invisible, and all devices of the person are signed out.

**Change a key.**

1. Write down the old value, for example version 1.
2. Create a new value (`openssl rand -base64 32`) and enter it as `ENCRYPTION_KEY` (Coolify: `SERVICE_REALBASE64_32_AIKEY`), together with `ENCRYPTION_KEY_VERSION=2` and `ENCRYPTION_KEY_PREVIOUS=1:<old value>`.
3. Deploy again. API keys are encrypted again when they are used next.

The same applies to photos with `MEDIA_ENCRYPTION_KEY` (Coolify: `SERVICE_REALBASE64_32_MEDIAKEY`) and `MEDIA_ENCRYPTION_KEY_*`. Old photos are **not** encrypted again: keep the old photo key as long as old photos exist. Only one previous key can be active at a time.

## Backup and restore

On the Docker host. The app stops for a short time during the copy.

```sh
ops/backup.sh <web-container> <postgres-container> /backup/2026-12-19
```

This gives `database.dump`, `media.tar` and checksums. Copy the folder **to another host**: volumes survive a new deployment, but not the loss of the server. The two keys and their version numbers are not in the backup on purpose. Keep them separately.

To restore on a new server:

1. Create the new service and set the two keys and the version variables to the **old values**. Docker Compose: use the saved `.env`, not `setup.sh`. In Coolify, database passwords may be new.
2. Start it once, until `garderobe` is healthy.
3. Run the restore:

   ```sh
   ops/restore.sh <web-container> <postgres-container> /backup/2026-12-19
   ```

4. Sign in and open a photo.

With a wrong photo key the app runs but shows no pictures. It never creates a new key silently and changes no file. Enter the correct key and restart.

## Updating

1. Make a backup.
2. Set `GARDEROBE_IMAGE` to the new version and deploy again. `migrate` runs before the app, each migration in its own transaction. If one fails, the job stops with an error and the database stays in the last good state.
3. To go back: enter the old version and deploy again. If the new version changed the database, also restore the backup of step 1.

**From 0.4.0 or older:** migration `0015_real_world_details` splits the answer about fit into upper and lower body and turns some answers of the style profile into lists. Nothing is lost. To go back to 0.4.0 you need the backup.

**From 0.2.1 or older:** migration `0011_languages` changes stored words such as colours and materials from German to language-independent values. Existing accounts stay in German. To go back to 0.2.1 you need the backup.

**From 0.3.1 or older:** migration `0012_appearance` adds three columns for the design. Existing accounts keep the look they know and see one hint about the new designs.

An applied migration is never edited later (checksum). New changes get the next number in `db/migrations`.

## Troubleshooting

| Sign | Cause and solution |
| --- | --- |
| Compose stops with `is missing a value` | A required value is missing in `.env`. Take it from your backup, do not create new keys |
| `migrate` ends with an error | Read its log. The database is rolled back. Enter the old version or fix the cause |
| `garderobe` stays unhealthy | Read its log. Often a key has the wrong format. The message gives the name, never the value |
| Links in invitations or emails are wrong | `BETTER_AUTH_URL` must be exactly the address in the browser |
| No photos visible | Wrong photo key. Enter the old one from the password manager and restart |
| The camera does not open | The address has no HTTPS |
| The image cannot be loaded | `docker login ghcr.io` on the server with a token with `read:packages` |
| The online search stops | The proxy must wait at least 180 seconds |

## Development

Needs Node 24 or newer, pnpm 11 and Docker.

```sh
pnpm install
pnpm dev:env      # .env.local with random test keys
pnpm dev:db       # PostgreSQL, only reachable on this computer
pnpm migrate
pnpm seed         # 60 synthetic pieces, password in .data/demo/login.txt
pnpm dev          # http://localhost:3200
```

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, PostgreSQL 16 with row level security, Drizzle, Better Auth.

Read before a change: [AGENTS.md](AGENTS.md) (rules), [DESIGN.md](DESIGN.md) (interface), [THEMES.md](THEMES.md) (designs), [LOGO.md](LOGO.md) (brand), [CI.md](CI.md) (specification of the pipeline).

## Testing

| Command | Tests |
| --- | --- |
| `pnpm lint`, `pnpm typecheck` | Style and types |
| `pnpm test` | Rules, selection against a complete enumeration (2 × 10,000 cases), AI layer, SSRF, languages |
| `pnpm test:db` | Row level security, registration, wearing, photos, keys, against a real PostgreSQL in a throwaway container |
| `pnpm test:integration` | API contracts, both installations, setup scripts |
| `pnpm test:e2e` | Flows in the browser against the finished image and the Coolify file |
| `pnpm test:smoke` | Both Compose files with a finished image (`GARDEROBE_IMAGE`) |
| `pnpm test:ops` | Container change, migration, backup, restore, wrong keys |
| `pnpm test:perf` | Speed with 1,000 pieces. First run `pnpm seed --items 1000 --email perf@garderobe.test` |
| `pnpm test:compare` | Comparison of the selection methods |
| `pnpm i18n:check` | Both languages complete, no fixed text in the interface |
| `pnpm themes:validate`, `pnpm themes:contrast` | Every design complete and readable in light and dark |
| `pnpm docs:check` | Links, language of the documents, both READMEs in step |
| `pnpm demo` | The same morning twice, pictures in `docs/evidence` |
| `pnpm ci:quick` | Fast check of your own change before a push |
| `pnpm ci:full` | All 15 jobs of the pipeline as on GitHub, see [docs/ci.md](docs/ci.md) |

`node ops/stack.mjs up` starts the Coolify file locally on `http://localhost:3300`, `down` removes it. `test:e2e`, `test:ops` and `test:perf` need the image `garderobe:0.1.0`.

What is reached, missed or not yet tested, with evidence: [docs/STATUS.md](docs/STATUS.md). Scripts for tests with people and devices: [docs/TESTPLAN.md](docs/TESTPLAN.md).

## Contributing

1. Work on a branch and keep the change small.
2. Every visible text needs an English and a German version, see [docs/INTERNATIONALIZATION.md](docs/INTERNATIONALIZATION.md).
3. Change `README.md` and `README.de.md` together.
4. Run `pnpm ci:quick`, open a pull request with a Conventional Commit title and fill in the template.

## Security

- **Row level security** catches a query that forgets the owner. But the web server sets the user context. Whoever takes over the web server completely can also set the context.
- **Encrypted photos and keys** protect copied volumes and backups. They do not protect against somebody with access to the running server, because the keys are there.
- **As the operator** you see no wardrobes of other people in the app. Technically you have the server.
- Addresses from people and shops are checked before each request. Internal network addresses are refused.
- The sign-in limit counts each internet address separately. Use a long, unique password.

Report a vulnerability to the owner of the repository in private, not in a public issue.

## License

The repository contains no license file. No rights to use, copy or distribute the code are granted beyond what the law allows. Ask the owner first.
