# Test, build and deliver

The binding specification is `docs/development/ci-specification.md`. This page describes what is implemented, how you run it locally and what still needs to be set in GitHub.

## Flow

One list of commands for GitHub Actions and for your computer: `ci/run.mjs`. Each job in `.github/workflows/ci.yml` only calls `node ci/run.mjs <job>`.

| Job | Needs | Checks |
| --- | --- | --- |
| validate | – | Conflict markers, line endings, YAML and JSON, disabled tests, published migrations, versions, exceptions, PR title, both Compose files, actionlint, ShellCheck, Hadolint, test lists |
| quality | validate | ESLint without a warning, route types, TypeScript, knip, client boundary, design tokens, logo, languages, documents |
| security | validate | gitleaks (commits and files), `pnpm audit`, licences, Semgrep |
| unit, database, integration | quality, security | Vitest with coverage, JUnit report, minimum number of tests, no skips |
| coverage | unit, database, integration | Merged raw data, totals, critical groups, changed lines |
| build | unit, database, integration, coverage | One production build as an OCI artifact with a manifest (SHA, lockfile, checksums, file tree) |
| e2e, visual, a11y, performance | build | Playwright against exactly this artifact. `e2e` and `a11y` run in parts on several machines at the same time |
| image | e2e, visual, a11y, performance | Complete reports of every part, then the runtime image from the same artifact, without a new build |
| smoke | image | Both Compose files, first account, restart, broken migration, operation drill |
| scan | image | Trivy for vulnerabilities and secrets in the image, SBOM |
| OUTFITNOISE Merge Gate | all 15 | Passes only if every job reports `success` |

No job has `continue-on-error`, `|| true` or a path filter. A cancelled, skipped or missing job makes the merge gate fail.

## Run it locally

```sh
pnpm ci:quick          # format, lint, types, code boundaries, languages, documents and the unit tests of the changed files
node ci/run.mjs unit   # one job, names as in the table
pnpm ci:full           # all 15 jobs in order, needs Docker, about 30 minutes
```

The browser jobs need `npx playwright install chromium firefox webkit` once. Screenshots run in a fixed container (`mcr.microsoft.com/playwright:v1.66.0-noble`), so that Linux, macOS and Windows make the same pictures. New reference pictures after an intended change: `node ci/browser.mjs visual --update`, then look at the pictures in the review. The pipeline never updates reference pictures itself.

A browser job can also run only some of its projects: `node ci/browser.mjs visual theme-visual-phone`.

The parts of `e2e` and `a11y` are in `PARTS` in `ci/browser.mjs`. One part: `node ci/run.mjs e2e paths`. Without a part, all projects of the job run one after the other. A new project belongs to exactly one part, and the list in `.github/workflows/ci.yml` must match. `tests/ci/workflow.test.ts` checks both.

Two browser jobs can run side by side when the second one gets its own port, for example `E2E_PORT=3311 node ci/browser.mjs a11y`. Run `performance` alone, because another job changes its values.

Reports are in `reports/ci/` (not in Git).

## Languages and documents

Both checks are part of `quality`, so they block a merge. Details and examples: [internationalization.md](internationalization.md).

| Command | Fails for |
| --- | --- |
| `pnpm i18n:check` (`ci/check-i18n.mjs`) | A key that is missing in one language, an empty text, a duplicate key, other placeholders or invalid plural forms, a fixed text in the interface. Unused keys are a note |
| `pnpm docs:check` (`ci/check-docs.mjs`) | A link or anchor that leads nowhere, a German section in an English document, READMEs that differ in sections, commands or links, a missing language switcher |

A fixed text that is correct (for example a brand) goes into `ci/i18n-exceptions.json` with file, text and reason. An entry that no longer matches anything also fails.

## Coverage

The product code is measured: `lib`, `i18n`, `app/api`, `app/actions`, `proxy.ts`, `scripts`. The pipeline scripts in `ci/` and `ops/` control Docker, registries and browsers. `tests/ci` and the run of the pipeline itself check them.

Measured on 2026-12-23:

| Measurement | Value | Target | Status |
| --- | --- | --- | --- |
| Statements | 90.59 % | 85 % | reached |
| Branches | 82.79 % | 80 % | reached |
| Functions | 88.24 % | 85 % | reached |
| Lines | 92.85 % | 85 % | reached |
| Critical code (lines) | 97.59 % | 95 % | reached |
| Reading AI answers (lines) | 95.48 % | 90 % | reached |
| Changed lines of a pull request | measured for each one | 90 % | – |

All targets are reached. In addition, the measured lower limit from `ci/coverage-baseline.json` applies. It may only go up (`node ci/check-coverage.mjs --raise` after new tests). A lower value than in the target branch blocks.

## Tests by area

| Area | Where | Status |
| --- | --- | --- |
| Rules, AI layer, SSRF | `tests/unit` | implemented |
| Languages: resolution, formats, prices, words | `tests/unit/i18n.test.ts` | implemented |
| Row level security, schema, data | `tests/db` | implemented |
| Upgrade of an old database | `tests/db/upgrade.test.ts` | implemented, from version `0002_app` (`ci/upgrade-baseline.json`) |
| Upgrade of German data to language-independent values | `tests/db/language-upgrade.test.ts` | implemented |
| API contracts, origin, sign-in, media, export, language per person | `tests/integration` | implemented |
| Both installations, setup scripts | `tests/integration/install.test.ts` | implemented. The test for folders without write access runs only on Linux and macOS |
| The pipeline itself | `tests/ci` | implemented |
| Critical paths in Chromium, Firefox, WebKit | `tests/e2e/critical.spec.ts` | implemented in German in all three, in English in Chromium on a phone |
| English interface and language switch | `tests/e2e/language.spec.ts` | implemented |
| Closet, details before saving, model list, own occasion, style questions | `tests/e2e/everyday.spec.ts` | implemented in German in Chromium and WebKit on a phone |
| Week planner: planning, swapping, usual week, week by the AI | `tests/e2e/week.spec.ts` | implemented in German in Chromium on a phone, in English in WebKit on a desktop |
| Trips: packing, packing list, days away, packing by the AI, deleting | `tests/e2e/trips.spec.ts` | implemented in German in Chromium on a phone, in English in WebKit on a desktop |
| Events: a look weeks ahead, a missing piece, another day, a look from **Outfits**, deleting | `tests/e2e/events.spec.ts` | implemented in German in Chromium on a phone, in English in WebKit on a desktop |
| Screenshots | `tests/e2e/visual.spec.ts` | implemented in both languages, references in `tests/e2e/__screenshots__` |
| Themes: contract, contrast, fonts, texts | `ci/check-themes.mjs`, `tests/unit/themes.test.ts` | implemented, part of `quality`, blocks the merge gate |
| Themes: choosing, saving, separation of accounts | `tests/e2e/themes.spec.ts` | implemented |
| Themes: every theme in light and dark | `tests/e2e/theme-looks.spec.ts` | implemented. Screenshots and axe: German on a phone, English on a desktop. Weekly also Firefox, WebKit, 320, 768 and 1920 px |
| Edge sizes | `tests/e2e/layout.spec.ts` | implemented. German: 320, 768 and 1024 px. English: 320, 430, 768 and 1440 px |
| Accessibility | `tests/e2e/a11y.spec.ts` | implemented in both languages, axe. Manual check see below |
| Performance | `tests/e2e/performance.spec.ts` | implemented, laboratory values |
| Single components | – | no test framework for components. The browser tests cover the interface |
| AI setup before onboarding | – | open: named as an acceptance case in docs/development/ci-specification.md, does not exist in the app as its own flow |

Extended matrix (Sundays at 02:17 UTC with `weekly.yml` and before each release, `CI_EXTENDED=1`): the critical paths in Chromium, Firefox and WebKit at 375×812, 412×915, 430×932, 1280×800, 1920×1080 and 844×390. `docs/development/ci-specification.md` plans this for every night. Because of the Actions minutes it runs once a week on purpose (decided on 2026-12-22).

## Performance

Five reference routes with Lighthouse (simulated 4G, CPU slowed down four times), the median of three runs against `ci/performance-budgets.json`. If the median is over a limit, two more runs follow each time, up to nine, because single runs on a shared machine differ a lot. The limits stay the same. The log names the number of runs and `benchmarkIndex`, the speed of the machine. JavaScript and CSS: bytes over the network without a cache. These are laboratory values from one computer, no data of real people.

Measured on 2026-12-23. The two languages added 10 to 13 KB of JavaScript per route.

| Route | Performance | LCP | TBT | JavaScript | CSS |
| --- | --- | --- | --- | --- | --- |
| `/anmelden` | 100 | 1.29 s | 70 ms | 195 KB | 11 KB |
| `/` | 100 | 1.21 s | 71 ms | 195 KB | 11 KB |
| `/schrank` | 100 | 0.78 s | 46 ms | 224 KB | 11 KB |
| `/outfits/kritik` | 100 | 0.62 s | 57 ms | 201 KB | 11 KB |
| `/noise` | 100 | 0.67 s | 41 ms | 193 KB | 11 KB |

CLS is 0 on every route. Accessibility and best practices are 100, on the public page SEO too.

`is-crawlable` is excluded: the app asks search engines on purpose not to list it.

## Accessibility by hand

axe finds only a part of the problems. Before a larger release, also check: screen reader (VoiceOver on iOS, TalkBack on Android) on Today, Closet and Add, in both languages. 200 % zoom. Only the keyboard through sign-in, adding and settings. Reduced motion.

## Exceptions

A finding that may stay is in `ci/exceptions.json`, with tool, rule, exactly one place, reason, responsible person, reference and end date (one year at most). Placeholders such as `*` or `high` are forbidden. An expired entry blocks.

There is no exception at the moment.

A new package must be 7 days old before it can be installed (`minimumReleaseAge` in `pnpm-workspace.yaml`). The list `minimumReleaseAgeExclude` there names the exact versions that were in the lockfile before this rule. From 2026-12-27 on they are all old enough, and the list can be deleted. If it stays, it does no harm, because it allows no other version.

## AI summary of a pull request

`.github/workflows/pr-summary.yml` starts when CI of a pull request ends with success or failure. Claude reads the pull request, its diff and its checks, and writes one comment with three parts: what changes, the risks and a merge recommendation. A new commit updates the same comment. A repeated run of the same commit does not start Claude again.

- It is optional and not a part of the merge gate. Without the secret `CLAUDE_CODE_OAUTH_TOKEN` the job only writes a notice.
- It runs only for branches of this repository and for Dependabot. Pull requests from forks get no summary, so their code never runs next to the token.
- The job checks out the default branch, not the pull request. A step first saves the description, the diff and the checks of the pull request as files in `.pr-summary/`. Claude sees the changes only as this text.
- The job installs the Claude Code CLI with a fixed version (`@anthropic-ai/claude-code`) in a step without the token, then calls `claude -p`. The Actions policy of the repository allows no third-party action, so `anthropics/claude-code-action` is not used.
- The text of a pull request is untrusted, for example the release notes of other projects in Dependabot pull requests. So Claude has only `Read`, `Grep` and `Glob`, reads only inside the checkout, gets no GitHub token and loads no settings or MCP servers of the repository. A separate step writes the comment and refuses a text that holds the Claude token.
- The recommendation can be wrong. The merge gate and your review decide.

## Publishing

A push publishes nothing. How a version is made, published and rolled back: [release-process.md](release-process.md).

## Settings in GitHub

The setup changed none of this itself.

| Setting | Value |
| --- | --- |
| Ruleset for `main` | Template `.github/rulesets/main.json`: no deletion, no force push, linear history, only through a pull request, conversations resolved, required check "OUTFITNOISE Merge Gate". For private repositories of a personal account this needs GitHub Pro (or Team/Enterprise) |
| Repository secret `DISCORD_RELEASE_WEBHOOK` | Optional: address of a Discord webhook. "Publish release" posts each new stable version there. Whoever knows the address can write into the channel |
| Repository secret `CLAUDE_CODE_OAUTH_TOKEN` | Optional: token for the [AI summary of a pull request](#ai-summary-of-a-pull-request). Make it with `claude setup-token` (Claude Pro or Max), then `gh secret set CLAUDE_CODE_OAUTH_TOKEN`. Each summary uses the limits of that subscription. For Dependabot pull requests, also set it as a Dependabot secret if the summary is missing there |
| Repository variable | `OUTFITNOISE_ATTEST=true` only with a plan that allows attestations for private repositories (Enterprise Cloud) |
| Actions | Workflow permissions "read" as the default. Only `publish.yml`, the weekly report and the AI summary need more. Allowed actions: from GitHub, from OutfitNoise and `docker/login-action`, `docker/setup-buildx-action`, `pnpm/action-setup`, each pinned to a full commit SHA. `tests/ci/workflow.test.ts` checks this |
| Dependabot | Switch on version updates. Updates come as a pull request with 7 days waiting time |
| Coolify | Switch off automatic deployments on Git pushes for this service |

Each run uses Actions minutes, and GitHub rounds up each job. Measured on 2026-12-25: 22 minutes duration and about 67 billed minutes for a push, about 24 minutes and 113 billed minutes for a release. Before `e2e` and `a11y` ran in parts, it was 27 and 58 minutes, with about 60 and 95 billed minutes, because each part prepares its own machine. The weekly run has the same parts as a release. Check the quota of your plan.

## Retention

Successful reports 7 days, reports of failed jobs 14 days, artifacts between jobs 3 days. Reports contain no real accounts, photos, sessions or keys. Test accounts are created at random.
