# Contributing to OUTFITNOISE

Thank you for your interest. OUTFITNOISE is maintained by one person, and every kind of help counts, not only code. English and German are both welcome.

Everybody here follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Ways to help

| You want to | How |
| --- | --- |
| Report an error | [Bug report](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=bug-report.yml) |
| Suggest something | [Idea or wish](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=feature-request.yml) |
| Improve the documentation | A pull request, or a [documentation issue](https://github.com/OutfitNoise/OUTFITNOISE/issues/new?template=documentation.yml) |
| Correct or add a language | [Internationalization](docs/development/internationalization.md) |
| Make the app more accessible | Tests with a screen reader and a real phone are especially helpful, see the [test plan](docs/development/test-plan.md) |
| Build a theme | [Themes](docs/design/themes.md) |
| Report a vulnerability | **Not in public**, see [SECURITY.md](SECURITY.md) |

**Never publish** keys, passwords, your `.env`, setup codes, invitation links, logs with private data or photos of real people and private wardrobes, also not in screenshots. The demo wardrobe (`pnpm seed`) is drawn and has no rights of other people in it.

## Before you write code

- For a small repair, just open a pull request.
- For something larger, open an issue first and wait for an answer. This protects you from work that does not fit the project.
- Set up the project: [Local development](docs/development/local-development.md).
- Read [AGENTS.md](AGENTS.md). These rules are for people and for AI agents.

## Pull requests

1. Fork the repository and make a branch from `main`.
2. Keep the change small, one topic per pull request.
3. Every visible text needs an English and a German version in `messages/`.
4. Change `README.md` and `README.de.md` together. The rest of the documentation is in English.
5. A new environment variable also belongs into both Compose files, `.env.example` and the [reference](docs/configuration/environment-variables.md).
6. Add a line to "Unreleased" in the [changelog](CHANGELOG.md) if people notice the change.
7. Run the fast check:

   ```sh
   pnpm ci:quick
   ```

8. The title is a [Conventional Commit](https://www.conventionalcommits.org/), for example `fix: photo stays visible after deletion`. Fill in the template.

The pipeline must be green. For first contributions, the maintainer has to start it by hand, so this can take a moment. Pull requests are merged as one commit (squash).

If you worked with an AI, you are still responsible for the result: understand it, test it, and be sure that you may contribute it.

## Licence of contributions

OUTFITNOISE is under the [GNU Affero General Public License, version 3](LICENSE). There is no contributor agreement to sign. As the [terms of GitHub](https://docs.github.com/en/site-policy/github-terms/github-terms-of-service#6-contributions-under-repository-license) say, you contribute under the same licence as the project. You keep your copyright. Contribute only what you made yourself or may pass on under this licence, and name the source and licence of foreign pictures, fonts and code.
