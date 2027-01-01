<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/branding/mark-dark.svg">
  <img src="docs/assets/branding/mark-light.svg" alt="OUTFITNOISE logo: a clothes hanger that turns into a sound wave" width="180">
</picture>

# OUTFITNOISE

**Your wardrobe. Your style. Your rules.**

A private web app that knows your clothes, suggests outfits for today and rates your look, with an AI provider of your choice or without AI.

**[outfitnoise.app](https://outfitnoise.app)** · **[📖 Documentation](https://docs.outfitnoise.app/en)** · **[🗺️ Roadmap](https://github.com/orgs/OutfitNoise/projects/1)**

[![Latest release](https://img.shields.io/github/v/release/OutfitNoise/OUTFITNOISE?label=release&color=c9231a)](https://github.com/OutfitNoise/OUTFITNOISE/releases/latest)
[![CI](https://github.com/OutfitNoise/OUTFITNOISE/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/OutfitNoise/OUTFITNOISE/actions/workflows/ci.yml)
[![Licence: GNU AGPLv3](https://img.shields.io/badge/licence-AGPL--3.0-0b0b0b)](LICENSE)

🌐 **English** | [Deutsch](./README.de.md)

</div>

![Today: an outfit from your own clothes with the weather of the day](docs/assets/screenshots/en/today-desktop.webp)

## About OUTFITNOISE

A full closet, and still nothing to wear. OUTFITNOISE keeps your clothes as photos on your own server and answers the question of the morning: **what do I wear today?** It looks at what you own, what is clean, the weather, the occasion and your taste.

- **For whom:** for people who like clothes, want to wear more of what they already have, and do not want to give photos of their wardrobe to a shop or a platform. For yourself, your household or a few friends.
- **What the AI does:** it recognises pieces in photos, puts looks together, rates an outfit and talks with you about style. It works with your own pieces and names what to change.
- **AI is your decision:** you choose the provider and enter your own key, sign in with OpenRouter or your ChatGPT Plus or Pro, or use a model in your own network. Closet, planning, statistics and simple suggestions also work without AI.
- **Why your own server:** photos, style profile and feedback are in your database. There is no advertising and no tracking.
- **How your data is used:** your preferences and pieces only shape your own suggestions. An AI provider gets only what a function needs, and only after you set one up. Your name, your email address and your place are never sent to it. [Data protection](docs/security/data-protection.md) lists every recipient.

## Features

| | |
| --- | --- |
| 👕 **Digital wardrobe** | Photos, categories, search, filters, favourites and statistics. Shoes, bags, jewellery and other accessories belong to it |
| 📸 **Clothing recognition** | A photo is enough. The AI suggests type, colours, pattern, material and brand, you confirm |
| 🧍 **Outfit scan** | One photo of a complete outfit becomes separate pieces for the closet |
| ☀️ **Outfits for today and tomorrow** | Up to four looks from pieces that you own and that are available, for the weather and the occasion |
| 🗓️ **Week planner** | One look for each of the next seven days, by the occasion and the weather of the day. No look and no top comes twice. Swap days, keep what you like |
| 🧳 **Pack for a trip** | Few pieces that make many looks, for the weather at the destination and the size of your bag, with a packing list to tick off |
| 💌 **A look for a date** | Reserve a look for a wedding or a concert, months ahead. The app reminds you in time if a piece is in the laundry or lent out |
| 🪞 **Recreate a look** | Give the app a picture of a look that you like. It rebuilds it from your own pieces, and names what is missing |
| 🔥 **Outfit rating** | First impression, grades, and the changes with the most effect, matched to your occasion and your style |
| 💬 **Noise AI** | A conversation about looks that knows your closet. Pieces that you do not own are removed |
| 🧬 **Style DNA** | A personal style profile and a memory. You can see, change and delete all of it |
| 🔎 **Product data** | Fill in a piece from a shop link or an online search |
| 🚀 **Personal start** | Language, theme and AI first, then a few questions about your style. You can skip all of it |
| 🎨 **Six themes** | Each one in light, dark or like the device |
| 🌍 **English and German** | Each person chooses their own language |
| 📱 **Made for the phone** | Installable as an app, and complete on the desktop |
| ✉️ **Invitation only** | No open registration. The data of each person is separated in the database |
| 🔑 **Your AI provider** | OpenAI, OpenRouter, Mistral, Groq, Ollama, LM Studio or another OpenAI-compatible address. Or sign in: with your own ChatGPT Plus or Pro without an API key, or at OpenRouter without copying one |
| 🏠 **Self-hosted** | One container image and PostgreSQL, with Docker Compose or Coolify |

What is measured, and what is not yet tested, is in the [status](docs/development/status.md). The quality of the answers depends on the model that you choose.

## Screenshots

All pictures show the real app with a drawn demo wardrobe. The answers of the AI in them come from a test provider.

| Closet | A piece and its details |
| --- | --- |
| ![Closet with pieces and filters](docs/assets/screenshots/en/closet-desktop.webp) | ![Details of a piece](docs/assets/screenshots/en/item-desktop.webp) |

| Outfit rating | Noise AI |
| --- | --- |
| ![Rating of an outfit photo](docs/assets/screenshots/en/rating-desktop.webp) | ![Conversation with Noise AI and a suggested look](docs/assets/screenshots/en/noise-ai-desktop.webp) |

| Outfit scan | Style DNA |
| --- | --- |
| ![Pieces found in an outfit photo](docs/assets/screenshots/en/scan-desktop.webp) | ![Personal style profile](docs/assets/screenshots/en/style-dna-desktop.webp) |

| Today | Week | Trip | Closet | Personal start | Theme selection |
| --- | --- | --- | --- | --- | --- |
| ![Today on the phone with the navigation at the bottom](docs/assets/screenshots/en/today-mobile.webp) | ![The planned week on the phone](docs/assets/screenshots/en/week-mobile.webp) | ![The packing list of a trip on the phone](docs/assets/screenshots/en/packing-list-mobile.webp) | ![Closet on the phone](docs/assets/screenshots/en/closet-mobile.webp) | ![First setup on the phone](docs/assets/screenshots/en/setup-mobile.webp) | ![Theme selection on the phone](docs/assets/screenshots/en/appearance-mobile.webp) |

## Theme showcase

Six looks for the same app. Each person chooses their own theme and one of three modes: light, dark, or like the device. The colours below are background, text and accent.

### NOISE · The Original

Black, signal red and loud condensed type. No round corners. This is the default, in dark.

| Light: `#f2f0eb` `#0b0b0b` `#c9231a` | Dark: `#0b0b0b` `#f2f0eb` `#ff3b30` |
| --- | --- |
| ![NOISE, Light](docs/assets/themes/en/noise-light-desktop.webp) | ![NOISE, Dark](docs/assets/themes/en/noise-dark-desktop.webp) |

### BLUSH · Soft & Playful

Rosé, round shapes and a romantic serif.

| Light: `#fff7fa` `#402832` `#ba376b` | Dark: `#1c1218` `#fff2f7` `#ff99bf` |
| --- | --- |
| ![BLUSH, Light](docs/assets/themes/en/blush-light-desktop.webp) | ![BLUSH, Dark](docs/assets/themes/en/blush-dark-desktop.webp) |

### VOGUE · Quiet Luxury

Paper, ink, fine lines and a little gold, like a fashion magazine.

| Light: `#f8f6f2` `#191816` `#715832` | Dark: `#141310` `#f8f4eb` `#d4b886` |
| --- | --- |
| ![VOGUE, Light](docs/assets/themes/en/vogue-light-desktop.webp) | ![VOGUE, Dark](docs/assets/themes/en/vogue-dark-desktop.webp) |

### PURE · Clean & Simple

Neutral surfaces without decoration. Only your clothes have colour.

| Light: `#f7f8fa` `#171717` `#282828` | Dark: `#111214` `#f5f6f8` `#f1f3f5` |
| --- | --- |
| ![PURE, Light](docs/assets/themes/en/pure-light-desktop.webp) | ![PURE, Dark](docs/assets/themes/en/pure-dark-desktop.webp) |

### EARTH · Naturally You

Linen, moss and clay. Warm and calm.

| Light: `#f5f1e8` `#34382d` `#506348` | Dark: `#171b15` `#f3eedf` `#a6bb91` |
| --- | --- |
| ![EARTH, Light](docs/assets/themes/en/earth-light-desktop.webp) | ![EARTH, Dark](docs/assets/themes/en/earth-dark-desktop.webp) |

### CHROME · Digital Identity

Violet night, cyan edges and a fine grid.

| Light: `#f3f2fc` `#18172b` `#6343bd` | Dark: `#101019` `#f1f1ff` `#b6a0ff` |
| --- | --- |
| ![CHROME, Light](docs/assets/themes/en/chrome-light-desktop.webp) | ![CHROME, Dark](docs/assets/themes/en/chrome-dark-desktop.webp) |

You want to build your own? The [theme guide](docs/design/themes.md) shows how.

## Getting started

You need a `linux/amd64` server with Docker or Coolify, and a domain with HTTPS. An AI provider is optional.

**Documentation:** every step with pictures, in English and German, at **[docs.outfitnoise.app](https://docs.outfitnoise.app/en)**. Start with the [quick start](https://docs.outfitnoise.app/en/getting-started/quick-start), [connect an AI](https://docs.outfitnoise.app/en/ai/connect) or [solve a problem](https://docs.outfitnoise.app/en/troubleshooting).

1. **Choose your way:** [Installation](docs/getting-started/installation.md) compares [Docker Compose](docs/deployment/docker-compose.md) and [Coolify](docs/deployment/coolify.md).
2. **Set the values:** [Environment variables](docs/configuration/environment-variables.md) explains each one.
3. **Create the first account:** [First setup](docs/getting-started/first-setup.md).
4. **Connect an AI, if you want:** [AI providers](docs/configuration/ai-providers.md).
5. **Make a backup:** [Backups](docs/administration/backups.md), also of your keys.

The files in [docs/](docs/README.md) belong to this version of the code. The [changelog](CHANGELOG.md) shows what is new.

## Community & contributions

OUTFITNOISE is an independent project, maintained by one person and open for everybody who wants to make it better. You do not have to write code:

- 🐛 [Report an error](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=bug-report.yml)
- 🗳️ [Vote for an idea on the roadmap](https://github.com/OutfitNoise/OUTFITNOISE/issues/35) with a 👍
- 💡 [Suggest a feature or share an idea](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=feature-request.yml)
- 📖 [Improve the documentation](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=documentation.yml)
- 🌍 [Correct a translation or add a language](docs/development/internationalization.md)
- ♿ [Test accessibility](docs/development/test-plan.md), for example with a screen reader
- 🎨 [Design a theme](docs/design/themes.md)
- 🔧 Open a pull request

[CONTRIBUTING.md](CONTRIBUTING.md) shows the way from the idea to the pull request, and the [Code of Conduct](CODE_OF_CONDUCT.md) applies to everybody. You can write in English or German. Please report vulnerabilities in private, as [SECURITY.md](SECURITY.md) describes.

## License

Copyright 2026 [panic-Patrick](https://github.com/panic-Patrick). OUTFITNOISE is **open source** under the [GNU Affero General Public License, version 3](LICENSE) (`AGPL-3.0-only`).

- **You may** use, host, change, share and sell it, in private and commercially.
- **You must** keep the copyright and licence notices and pass on the source code under the same licence. If you change the app and let other people use it over a network, offer them the source code of your version.
- There is no warranty.

This is a short summary, only the text in [LICENSE](LICENSE) counts. Fonts and packages of other people keep their own licences.
