# OUTFITNOISE documentation

> 📖 **You want to install or use OUTFITNOISE?** [docs.outfitnoise.app](https://docs.outfitnoise.app/en) has guides with pictures and a search, in English and [German](https://docs.outfitnoise.app/de).

The READMEs introduce the project. The pages in this folder belong to this version of the code and explain how to run, use and change it. They are in English.

| You want to | Read |
| --- | --- |
| Install OUTFITNOISE | [Installation](getting-started/installation.md) |
| Create the first account and set up the app | [First setup](getting-started/first-setup.md) |
| Look up a setting | [Environment variables](configuration/environment-variables.md) |
| Connect an AI | [AI providers](configuration/ai-providers.md) |
| Make a backup or move to another server | [Backups](administration/backups.md) |
| Solve a problem | [Troubleshooting](troubleshooting.md) |
| Change the code | [Local development](development/local-development.md) and [CONTRIBUTING.md](../CONTRIBUTING.md) |

## Getting started

- [Installation](getting-started/installation.md): requirements, and which way fits you
- [First setup](getting-started/first-setup.md): first account, keys, language, theme, AI

## Deployment

- [Docker Compose](deployment/docker-compose.md): your own server without a platform
- [Coolify](deployment/coolify.md)
- [Reverse proxy](deployment/reverse-proxy.md): HTTPS with Caddy, nginx or Traefik
- [Updates and rollback](deployment/updates.md)

## Configuration

- [Environment variables](configuration/environment-variables.md): the complete reference
- [AI providers](configuration/ai-providers.md): your own key, your ChatGPT plan, local models, a provider for everybody
- [Encryption keys](configuration/encryption.md): what they protect, how to change them, what happens if they are lost

## Features

- [Wardrobe](features/wardrobe.md): photos, details, outfit scan, background removal
- [Outfits and ratings](features/outfits.md): Today, ratings, Wardrobe Check, Noise AI
- [Style profile](features/style-profile.md): Style DNA and memory
- [Product search](features/product-search.md): shop links and online search

## Administration

- [Users, email and passwords](administration/users.md)
- [Backups, restore and server migration](administration/backups.md)

## Security

- [Security overview](security/overview.md): what is protected, and what is not
- [Data protection](security/data-protection.md): which data leaves your server

To report a vulnerability, read [SECURITY.md](../SECURITY.md).

## Development

- [Local development](development/local-development.md)
- [Architecture](development/architecture.md)
- [Testing](development/testing.md)
- [Database migrations](development/database-migrations.md)
- [Internationalization](development/internationalization.md)
- [Pipeline](development/ci-cd.md) and its [specification](development/ci-specification.md)
- [Release process](development/release-process.md)
- [Status](development/status.md): what is reached, missed or not yet tested, with evidence
- [Test plan](development/test-plan.md) for tests with people and devices

## Design

- [Design system](design/design-system.md)
- [Themes](design/themes.md)
- [Logo and brand](design/logo.md)
