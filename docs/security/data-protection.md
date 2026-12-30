# Data protection

Your wardrobe is on your own server. The app has no tracking, sends no statistics to the project and loads no fonts or scripts from other servers. This page is a technical description, not legal advice. Whoever runs an installation for other people is responsible for it.

## Where the data is

| Data | Place | Protection |
| --- | --- | --- |
| Accounts, sessions | PostgreSQL, schema `auth` | Passwords only as a hash |
| Pieces, looks, style profile, conversations, ratings | PostgreSQL, schema `app` | Row level security for each person. Not encrypted in the database |
| Photos | Volume `garderobe-media` | Encrypted with `MEDIA_ENCRYPTION_KEY` |
| API keys | PostgreSQL | Encrypted with `ENCRYPTION_KEY`, bound to the person and the address |
| Sign-in with a ChatGPT plan | PostgreSQL | Encrypted with `ENCRYPTION_KEY`, bound to the person. Beside it only the id of the account at OpenAI, never its name or email address |

## What can leave your server

| Recipient | What | When |
| --- | --- | --- |
| Open-Meteo | Coordinates rounded to about 1 km | Only with a selected place |
| Photon (`photon.komoot.io`) | The text in the field of the place search. The service sees the address of your server, not you. The app stores only the name of the place and rounded coordinates, no street | Only while you search for a place in the settings |
| Your AI provider | Photo of a piece (also for background removal, if you ask for it), outfit photo, rating photo with your words about the occasion, inspiration sheet, description of available pieces, small pictures of these pieces for the daily looks only if you allow it in the settings, occasion, note and weather, for **Plan week with AI** the occasion and weather of up to seven days with their number instead of a date, style profile, memory, feedback and recently worn looks, chat messages, search words and region of the online search, your language. Never name, email address or place | Only if you set it up |
| OpenAI, for the sign-in with a ChatGPT plan | What the sign-in needs, the name OUTFITNOISE and a random-looking id of your installation. The requests to the AI are those of the line above | Only if you connect your plan |
| OpenRouter, for the sign-in instead of a key | The name OUTFITNOISE and, where OpenRouter leads back, the address of your installation | Only if you choose **Sign in with OpenRouter** |
| A shop | Request for the page and picture whose link you enter or that an online search found. The shop sees the address of your server, not you | Only if you have the page read or search online |
| GitHub (`api.github.com`) | The question for the newest version, nothing else. GitHub sees the address of your server | When the operator opens the settings, at most every 15 minutes. Off with `UPDATE_CHECK=false` |
| Your mail server | Address and link | Only with SMTP |

- What you write, and earlier answers of Noise AI, keep their language. OUTFITNOISE sends nothing to a translation service.
- Sizes, age, gender and everything about the body stay on the server until the person allows it in the style profile.

## Rights of the people

- **See and change:** everything the app learned is under Style DNA and Noise AI Memory.
- **Take along:** Settings → Account → **Download my data**, a JSON file without photos, without the API key and without the ChatGPT sign-in.
- **Delete:** Settings → Account → **Delete account**. Backups keep the data until you delete them.

## Synthetic pictures

All clothes in the documentation, in the tests and in the demo are drawn by `demo/render.ts`. No real person and no real wardrobe is in this repository.
