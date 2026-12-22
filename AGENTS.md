<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Frontend & Design System

Read DESIGN.md before implementing or modifying any frontend component,
page, layout, navigation or interaction.

Follow the defined design tokens, typography, responsive behavior,
component patterns and accessibility requirements.

Maintain visual consistency across all existing and new features.

Read LOGO.md before changing the logo, header, sidebar, authentication pages
or app icons. Use the BrandLogo component described there and check available
space, contrast and accessible link names.

Validate UI changes with Playwright MCP on mobile and desktop whenever
available. Inspect rendered screenshots and fix visual regressions
before completing the task.

## Branding

Always read LOGO.md before creating or modifying logos,
brand elements, headers, sidebars, authentication pages,
splash screens or app icons.

Follow the defined proportions, colors, typography and
responsive behavior. Reuse existing SVG assets and the
central BrandLogo component.
## CI/CD and installation

Read CI.md (specification) and docs/ci.md (what is implemented) before changing
workflows, Dockerfiles, Compose files, migrations, test configuration or ci/.

- One command list for GitHub and local runs: `node ci/run.mjs <job>`. Before a
  push run `pnpm ci:quick`; for pipeline changes run the touched jobs locally.
- Never add `continue-on-error`, `|| true`, path filters, `.only`/`.skip`, fixed
  waits or automatic snapshot updates. Never lower a limit in
  `ci/coverage-baseline.json` or `ci/performance-budgets.json`. Accepted findings
  go only into `ci/exceptions.json`, narrow and with an end date.
- `docker-compose.yml` and `docker-compose.coolify.yml` describe the same
  installation. Change both together; `node ci/compose-check.mjs` must pass.
- Never rename services, volumes, database roles or environment variables
  without a migration path. Setup scripts must never regenerate existing keys
  or database passwords.
- Published migrations are locked by checksum (`ci/migrations.json`). Add a new
  numbered file and run `node ci/check-repo.mjs --migrations`.
- Do not publish images or releases, change environments or rulesets, or deploy
  without an explicit request.
