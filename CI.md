# OUTFITNOISE · CI/CD and Merge Rules

## Task for the Development Agent

Implement these rules in the existing repository. Deliver executable workflows, tests, local commands and the documentation for them. Start with an inventory and then work through the steps independently. Keep existing stricter checks. The following job ids are a target picture. Adapt internal names to the repository and keep dependencies and status checks in step.

**Release rule** — First, static checks and all tests that can run without a production build must pass. Then the application is built once and exactly this build is tested in the browser. Only after that, the deliverable container image is built and tested. Only the tested artifact of the approved commit may be published.

Separate the implementation from a real publication. During the setup, do not publish images or releases, do not change production deployments and do not activate repository rules without the necessary permission and request.

## 1. Inventory and Introduction

1. Read existing project rules, especially AGENTS.md, DESIGN.md, LOGO.md and PRODUCT_DISCOVERY.md, if they exist. Record workspaces, lockfile, Node version, build scripts, database, test frameworks, Dockerfiles and all existing workflows.
2. Determine the default branch, active rulesets, exact check names, deployment triggers, supported platforms and the available GitHub features, as far as they are visible. Mark what is unknown. Do not invent branches, secrets, accounts or existing features.
3. Run the existing checks unchanged. Record initial values for errors, number of tests, coverage, duration and bundle size. Separate existing errors from regressions. Fix causes as far as they belong to the task.
4. Take over existing tools and the package manager from the lockfile. Pin runtime and package manager to match the project. Install with an immutable lockfile. No additional local AI service, no paid third party as a CI requirement.
5. First build the complete, unrestricted PR pipeline. Activate the merge rule only after one successful and one deliberately failing test PR, if such GitHub tests are authorised. Otherwise document the open live acceptance. Keep old required checks until their replacement is proven.

## 2. Binding Job Graph

Orchestrate the required jobs centrally in `.github/workflows/ci.yml`. Use called reusable workflows if necessary. Every entry of the table is a direct predecessor of `merge_gate`. The middle column also describes the dependencies between the jobs.

| Job id | Direct predecessors | Acceptance criterion |
| --- | --- | --- |
| validate | none | Repository, workflows, lockfile and test configuration valid |
| quality | validate | Format, lint, types, architecture, design and i18n passed |
| security | validate | Secrets, dependencies and mandatory static security analysis checked |
| unit | quality, security | Unit and component tests passed |
| database | quality, security | Migration, permissions and user isolation passed |
| integration | quality, security | API, auth, storage and AI contracts passed |
| coverage | unit, database, integration | Expected reports complete, thresholds reached |
| build | unit, database, integration, coverage | Production build successful, artifact and manifest present |
| e2e | build | Critical user paths passed against the production build |
| visual | build | Screenshots and layout checks passed, all themes in light and dark |
| a11y | build | Automatic accessibility checks passed, all themes in light and dark |
| performance | build | Binding budgets kept, measurement reports present |
| image | e2e, visual, a11y, performance | Deliverable image built locally, without a push |
| smoke | image | Exactly this image starts and passes smoke tests |
| scan | image | Exactly this image scanned, SBOM present |
| merge_gate | all 15 jobs | Every expected required job reports success |

- Use regular success conditions for all jobs. Reserve `always()` for evaluation and safe diagnosis. A separate error report must not start a build or publication.
- Tests may start isolated database and mock containers before the production build. Type generation and test transpilation belong to the test preparation.
- Run independent jobs of a stage in parallel. Limit parallelism by measured duration and resources. Initial values for timeouts are 10 minutes for static checks, 20 for test and build jobs, 30 for browser and image jobs. Adjust them with documented measurements.
- No silent exceptions. No `continue-on-error`, `|| true`, `--passWithNoTests`, automatically updated snapshot or lowered limit for a green status. In shell pipelines, make sure that error codes are passed on.
- Required jobs with tests must prove at least one expected test and a valid result report. Empty files, missing suites and incomplete shards are errors. For each matrix, check the expected combinations against the real reports. Use unique artifact names per job and shard.

## 3. Events and Merge Gate

- Start the complete CI for PRs against protected target branches, including new commits, reopening, change from draft and a changed target branch. Also check pushes to protected branches, manual runs and, with an active merge queue, `merge_group: checks_requested`.
- For PRs, use the intended test merge commit, and for merge groups their common commit. Record the SHA that was really checked out in the manifest. No approval through an earlier green state of the branch.
- No global path filters or conditional required jobs. Pure documentation changes also go through the complete graph at first. A later fast path needs its own tested decision rules and an explicit gate policy.
- Group replaceable PR runs by workflow and PR number. Cancel only outdated PR runs. Separate merge groups, protected pushes, releases and deployments. Prevent an old run from overwriting a newer release.
- In the ruleset, set the unique check name that GitHub really reports and, if possible, the expected GitHub App. Avoid jobs with the same name in other workflows.

### Reference for the Last Job under jobs

The job needs no checkout, no network request and no secrets. `needs` contains only direct dependencies. The separate target list also recognises entries that were removed by mistake. The following step evaluates only the results but also receives the outputs of the jobs.

```yaml
merge_gate:
  name: OUTFITNOISE Merge Gate
  if: ${{ always() }}
  runs-on: ubuntu-latest
  timeout-minutes: 2
  permissions: {}
  needs: [validate, quality, security, unit, database, integration, coverage, build, e2e, visual, a11y, performance, image, smoke, scan]
  steps:
    - name: Check completeness and success
      env:
        JOBS: ${{ toJSON(needs) }}
      run: |
        node <<'NODE'
        const fs = require('node:fs')
        const expected = 'validate quality security unit database integration coverage build e2e visual a11y performance image smoke scan'.split(' ')
        const jobs = JSON.parse(process.env.JOBS)
        const extra = Object.keys(jobs).filter(id => !expected.includes(id))
        const rows = expected.map(id => [id, jobs[id]?.result ?? 'missing'])
        const failed = rows.filter(([,status]) => status !== 'success')
        const summary = ['## OUTFITNOISE Merge Gate', '', '| Job | Result |', '|---|---|',
          ...rows.map(([id,status]) => `| ${id} | ${status} |`)]
        if (extra.length) summary.push('', 'Unplanned jobs ' + extra.join(', '))
        fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary.join('\n') + '\n')
        if (failed.length || extra.length) process.exitCode = 1
        NODE
```

If preceding jobs need outputs, limit them to short metadata that is not confidential, such as digests. Never print the complete `needs` object. Check with a workflow test that the target list, the direct dependencies and all required job ids match. A completely cancelled workflow can also lose the evaluation job. The branch protection must then still block because the current success is missing.

## 4. Quality and Security

### Source Code and Repository

- Check YAML, GitHub Actions with actionlint, shell scripts with ShellCheck, Dockerfiles and the Compose configuration with test values. Detect conflict markers, build artifacts committed by mistake and invalid manifests.
- Use existing formatters in check mode, ESLint with zero new warnings, a separate type check including the necessary Next.js type generation, checks for orphaned imports, dependencies and forbidden client-server transitions.
- Check design tokens and central UI components with suitable lint rules. Judge visible proportions in the browser. For BrandLogo, use the symbol from `./OUTFITNOISE.svg` and the wordmark in Exo 2 Black Italic. Do not require other logo files.
- Check all language files for key parity, empty values, placeholders and valid plural forms of each language. Consider dynamic keys and accessible names. Brand and product names stay unchanged.

### Trust Boundaries

- By default `contents: read`, without write permissions or production secrets. For a checkout that needs no later Git write access, set `persist-credentials: false`. Pin Actions and reusable external workflows to checked full commit SHAs with a version comment.
- PRs, forks and Dependabot get the same working test path without secrets. Use isolated short-lived runners. Never run untested PR code with release permissions. Separate caches and artifacts by trust area. No access from PR jobs to Coolify, the production network or private runners with a shared Docker socket.
- A PR can change its own CI. Protect workflow files, tests, gate scripts, baselines, lockfiles and exception lists through review. If available, use workflows or rulesets that are enforced for the whole organisation. Check the real effect. CODEOWNERS alone is not an approval mechanism.
- Scan the relevant range of commits for secrets and the state of the dependencies for known vulnerabilities. Check direct and transitive packages, the runtime image and licence changes. Block critical and high findings and real secrets. Report moderate and low findings visibly. If a required scanner fails, the check counts as incomplete.
- Use a static security analysis that can be evaluated locally as a required job, or integrate CodeQL with an evaluation that really blocks. With separate GitHub code scanning, also activate merge protection or document it as a setup step. A SARIF upload alone does not prove that there are no findings.
- Exceptions need a narrow rule or advisory id, affected component, reason, responsible person, ticket and end date. Expired or general exceptions block. No secrets or raw data from private requests in logs or artifacts.

## 5. OUTFITNOISE Test Contract

Use existing unit and component frameworks, real temporary databases, controlled storage test instances and local HTTP fixtures. Block unexpected provider calls during the tests. Set reproducible values for time, time zone, random values and seed data. Isolate every parallel worker. Before a reset or migration, run a technical check that the test target is isolated.

| Area | Positive case | Negative or competing case |
| --- | --- | --- |
| Invitations | Admin invites, account is created exactly once | Expired, blocked, public registration, two redemptions at the same time |
| AI before onboarding | Connection with text and image analysis tested, wizard starts | Missing key, unsuitable model, direct route or API call without approval |
| Style profile | Pause, continue, complete, edit later | No forced restart after completion, no duplicate records |
| User isolation | A reads and changes own clothes | B gets no pictures, API keys, memories, pieces or export data of A |
| Wardrobe | Upload, image orientation, categories, search, favourites | Broken images, duplicates, excess size, parallel changes, orphaned files |
| Outfit rating | Rating uses profile, stock, belts and chains | Foreign, invented, deleted or blocked pieces are discarded |
| AI memory | Confirmed feedback influences later answers | Temporary wishes stay temporary, deleted memories also disappear from caches |
| Product search | Stock first, then approved search and confirmed import | With an existing match or a disabled search, exactly zero search calls |
| Product comparison | Correct print and colour variant, correction can be saved | The same band logo with another motif is not a certain match |
| Product import | Structured product page, variant, preview, confirmation | Missing rights, wrong URL, forbidden target address, timeout, damaged file |
| Image editing | Keep the original, run only the chosen edit | An image that is already usable causes no unnecessary cost |
| Provider | Text, vision, tools and structured answers through fixtures | Invalid JSON, broken stream, 401, 429, 5xx, missing capability, expired credit |
| Deletion and export | Own records including linked media considered | No foreign data, repetition stays safe, errors leave a consistent state |

Add tests for functions that really exist. Mark planned product functions that are not yet implemented explicitly as open acceptance cases. No green placeholder tests, no new product development in the CI task.

### Database and Migrations

Test a complete new installation and the upgrade from the last supported, clearly defined schema with representative old data. For the first publication, use a documented starting point. Check constraints, foreign keys, transactions, triggers, generated types and that existing data can still be used.

With Supabase, check RLS and private storage buckets with real test roles for anonymous, A, B, admin and a disabled account. Privileged connections are intended only for setup and cleanup. Detect published migrations that were changed later. Destructive changes need a documented data transfer, restoration and check of version compatibility.

### Coverage

| Measurement | Target |
| --- | --- |
| Statements, lines and functions | 85 % each |
| Branches | 80 % |
| Changed executable lines | 90 % |
| Auth, authorisation, key management, user isolation and critical validation | 95 % lines each |
| Validation of AI answers | 90 % lines |

Merge raw data with consistent source paths. Do not add percentages. Check the diff against the suitable merge base commit with enough Git history. If the comparison base is missing, the job must give a useful error message. With zero changed executable lines, document the reason and still check the totals.

If the existing code is below the targets, freeze the measured initial values per metric as a lower limit. Enforce the diff limit immediately and document the improvement. No decline through changed exclusions or rounding. Check exceptions for generated files in the review.

## 6. Build and Browser Acceptance

Build from a clean checkout in production mode. Use local test values and the real framework configuration. Check that neither test keys nor private variables get into the deliverable client. Pack the complete runtime environment, including static assets, necessary hidden framework folders and file permissions, into a defined archive. Exclude local .env files, caches and test data. Record SHA, lockfile hash, runtime, target platform and archive checksum in the manifest.

Every browser job loads the matching artifact from the same run, checks manifest and checksum, starts the application in production mode and waits for readiness with a limited time. No separate new build per browser. If necessary, provide the provider mock through a strictly isolated test environment. Do not deliver a public switch that bypasses authentication or permissions.

| Run | Browsers and sizes | Scope |
| --- | --- | --- |
| PR and merge group | Chromium 390×844 and 1440×900 | Complete critical paths |
| PR and merge group | Firefox 1440×900 and WebKit 390×844 | Login, AI configuration, upload, rating and import |
| PR and merge group | Chromium 320×568, 768×1024, 1024×768 | Layout limits, menus and dialogs |
| Every night and before a release | Chromium, Firefox, WebKit | Extended suite with 375×812, 412×915, 430×932, 1280×800, 1920×1080 and landscape |

- **Playwright** — Use roles, labels and web-first assertions. No fixed waiting times, no exclusive `only`, no skips without a reason. Allow at most one diagnostic retry in the PR. Treat tests that only pass on a retry as errors with `failOnFlakyTests` or a checked report evaluation. Name infrastructure problems separately.
- **Mobile** — Check bottom navigation, quick actions, sheet scrolling, focus after closing, browser back, keyboard operation and covered inputs. Check horizontal overflow and visible action areas with long translations. Mark real device tests for on-screen keyboard and safe areas separately.
- **Visual regression** — Login, AI setup, onboarding, dashboard, closet, outfit rating, product selection, Noise AI and error states, each on mobile and desktop. Fix browser, OS, fonts, fixtures, time and animations. Deliver expected, actual and difference. Update baselines only locally on purpose and give the reason in the review.
- **Accessibility** — Check with axe and keyboard tests, including open dialogs, error and loading states. Block critical, serious and new confirmed violations. Document manual WCAG 2.2 AA checks separately.
- **Performance** — Measure three runs per reference route under fixed conditions. Target medians for Lighthouse are 90 performance, 95 accessibility, 95 best practices and 90 SEO, the last only on public pages. Targets are LCP under 2.5 s, CLS under 0.1 and TBT under 200 ms. Use versioned budgets per route for delivered JS, CSS and loading times. Block reproducible excesses of the defined limits. Missing measurements are errors. Do not confuse laboratory values with real user data.

## 7. Docker Compose and Coolify

### 7.1 Two Independent Ways of Installation

Use one common production Dockerfile and, per platform, the same tested app image for both ways of installation. Each of the two production Compose files must work alone. A possible development file stays separate.

| Property | `docker-compose.yml` | `docker-compose.coolify.yml` |
| --- | --- | --- |
| Installation | Docker Compose with a local .env | Coolify → Services → Docker Compose Empty |
| Image reference | GARDEROBE_IMAGE as a required value | the same reference as a required value |
| Credentials | explicit required variables, safe first setup | Coolify magic variables |
| Public URL | BETTER_AUTH_URL from the environment | SERVICE_URL_GARDEROBE_3000 |
| App port | configurable, by default 127.0.0.1:3000 | internally 3000, through the Coolify proxy |
| Migration | one-time job with an exit code check | additionally exclude_from_hc, only for migrate |
| PostgreSQL | internal only | internal only |

Take over existing technical names from the Garderobe template. In particular, changes to the branding must not rename existing volumes, database roles, keys or service names. If the current template already has the standard file name, first save its content for the Coolify variant. For existing installations, document the change of the file name and how the previous assignment of project and volumes is kept.

### 7.2 Variable Contract

Check the real names and formats against the configuration validation of the app and the migration script. For the delivered template, keep this assignment.

| Target | Standard variable | Coolify source |
| --- | --- | --- |
| External auth URL | BETTER_AUTH_URL | SERVICE_URL_GARDEROBE_3000 |
| Auth secret | BETTER_AUTH_SECRET | SERVICE_PASSWORD_64_AUTHSECRET |
| First setup | SETUP_TOKEN | SERVICE_PASSWORD_64_SETUP |
| AI key encryption | ENCRYPTION_KEY | SERVICE_REALBASE64_32_AIKEY |
| Media encryption | MEDIA_ENCRYPTION_KEY | SERVICE_REALBASE64_32_MEDIAKEY |
| App role in app and migration | DB_PASSWORD | SERVICE_PASSWORD_64_APPDB |
| Auth role in app and migration | AUTH_DB_PASSWORD | SERVICE_PASSWORD_64_AUTHDB |
| Admin name in PostgreSQL and migration | POSTGRES_USER | SERVICE_USER_POSTGRES |
| Admin password in PostgreSQL and migration | POSTGRES_PASSWORD | SERVICE_PASSWORD_64_PGADMIN |

- For standard Compose, use mandatory interpolation with `:?` for missing or empty required values. Keep .env.example free of real secrets and of secrets that would work everywhere. No automatic assignment of a default password.
- Offer `scripts/setup.sh` and `scripts/setup.ps1` for the standard installation. Generate independent cryptographic random values. Both encryption keys must be 32 bytes long after Base64 decoding. If .env exists, never overwrite or rotate it without being asked, and never silently create missing keys of an existing installation again. For an incomplete old configuration, point to the restoration. Prevent partial writes and protect file permissions. No secret output in CI logs.
- Keep both key versions and optional previous keys, SMTP, media quota, time zone, AI defaults and restrictions for private AI hosts. Optional fields stay optional. DB admin values may only get into PostgreSQL and the migration.
- Document the separate backup of keys, media and database. Explain how users configure the public URL and the host binding for LAN or proxy operation. An existing Coolify stack must not get new keys during an update.

### 7.3 Required Checks in the Existing Job Graph

Integrate the following steps into the existing required jobs. The final gate job keeps its 15 direct predecessors. New separate required jobs need a matching change of the graph, the target list and the tests.

**validate · before the build**

1. Parse both files with detection of duplicate YAML keys. Check standard Compose with `docker compose --env-file <temporary test file> -f docker-compose.yml config --quiet`. Create the test values only temporarily. Use an isolated working directory without a real .env and without inherited project variables.
2. Check negative cases for each required variable with a missing and an empty value. The validation must fail. Make sure that standard Compose needs neither Coolify variables nor Coolify extensions.
3. Check the original Coolify file separately for the expected magic variables, URL declaration and the narrow health check exception. For the Docker test, create only a temporary copy. Remove only the Coolify extension at the migration job that was validated before, and simulate the resolution with synthetic values. Unknown deviations are errors. Check the normalised copy with Docker Compose.
4. Compare both resolved structures against an explicit list of allowed differences. Limit it to URL declaration, variable sources, host port, internal port declaration and the Coolify exception. Compare all other content, including images, entrypoints, roles, networks, mounts, health checks, restart rules, dependencies, security options and optional defaults. Check the origin of shared values with different test values per secret. Messages contain only field paths.
5. For the template, enforce `garderobe`, `migrate` and `postgresql`. App and migration use the same image. PostgreSQL is the same version in both variants, currently postgres:16-alpine. No published database port. The migration waits for the healthy database, the app additionally for the successfully completed migration. Keep `garderobe-media` and `postgresql-data`, `no-new-privileges` and `cap_drop: ALL` for app and migration.

**integration · before the build**

Test both setup scripts with isolated folders and a suitable shell. Check the first run, independent values, correct format, unchanged file in the second run, stop with an incomplete file and behaviour with write errors. Check that a wrong variable reference, an additional published DB port or a loosened dependency really makes the structure comparison fail.

**smoke · after the image build**

Start standard Compose and the normalised Coolify test copy separately with unique CI project names and the same locally loaded tested app image. For the internal Coolify port, run the health check in the test network. No registry push is necessary. Check migration success, readiness, first setup, login and media access. Create containers again while keeping the test volumes and check that data and encrypted test values stay readable. Check separately that a failing migration job prevents the start of a fresh app. Clean up only resources of the test project concerned.

A normalised Compose run simulates the platform. In the report, name the real Coolify import, the creation of magic variables, proxy routing and restart separately. A real platform test only takes place in an authorised test instance. Keep the standard installation fully usable without Coolify.

### 7.4 Containers, Releases and Optional Deployment

1. **Build the image** — After the browser approval, create a minimal multi-stage image with a suitable non-root user, matching .dockerignore, health check and runtime configuration. Use the tested artifact if the target platform matches. If Docker must compile again, test the real container again with all critical user paths.
2. **Prove identity** — Export one OCI artifact per target architecture with checksum and manifest digest. Pass the same artifact on to smoke and scan. Compare archive hash with archive hash and registry digest with the matching OCI manifest digest. Do not confuse these values with the local image id.
3. **Test** — Test start, health check, static assets, login, database, private media, controlled shutdown and the documented Compose installation. Scan operating system and packages with a maintained vulnerability database. Create an SBOM as SPDX or CycloneDX. Test AMD64 and every other platform that is offered, especially ARM64, before the publication.
4. **Approve** — A release only through a protected SemVer tag or an explicitly approved run on a protected state. Resolve the tag to an immutable commit SHA and check that it belongs to the approved history. For this SHA, run the complete graph including the extended matrix in the trusted release run. A green PR commit alone is not enough. No publication from forks, PRs or untested artifacts of other runs.
5. **Publish** — Separate the build without write permissions from the publish job with minimal registry permissions. Verify the tested digests before and after the transfer without changing the manifests. For several platforms, create the index only from tested manifests. Create provenance and check the assignment to repository, workflow and commit, as far as supported. Give OIDC and attestation permissions only to the jobs intended for them.
6. **Versioning** — Use immutable SemVer and commit tags. Beta and RC get their own tags. Update moving aliases such as latest only after a successful approval and only forward for stable versions. No alias update after partial errors. Repetitions check existing digests and do not overwrite foreign versions.
7. **Roll out** — Coolify is optional and disabled by default. After a successful publication, deploy explicitly by digest. Check whether Git webhooks would bypass the approval. Document the change and keep Compose working for independent self-hosting. Serialise production releases and deployments per target. Record the last working digest and the matching schema state.
8. **Restore** — Check readiness, delivered version and central user paths. After an error, go back to the previous image only if schema compatibility is confirmed. Otherwise stop and apply the documented restoration plan. No automatic destructive database rollbacks.

## 8. Repository Rules and Developer Workflow

- Protected branches only through a PR, no force pushes or deletion. Require current checks through a merge queue or a current target branch. Resolve open review threads. New commits invalidate outdated approvals if reviews are mandatory.
- A maintainer must be able to merge their own changes through green PRs. Do not require an impossible self-approval. Plan a maintainer review for external contributions. With several active maintainers, plan at least one independent approval. Document which distinction can be enforced technically and which one stays organisational.
- For squash merges, check the PR title for Conventional Commits. Make sure that metadata changes start a new evaluation. PR template with motivation, tests, screenshots, migrations, new variables and effects on self-hosting. CODEOWNERS only with real, authorised accounts.
- Set up Dependabot or the existing alternative for application, Docker and Actions. Group compatible updates, separate major changes and run all required checks. No automatic merge without the intended approval.
- Provide `ci:quick` for format, lint, types, i18n and affected unit tests. `ci:full` runs the same executable steps locally in the same order. Use the same scripts in Actions. Document minimum requirements and deviations for GitHub-specific checks.
- Report SHA, duration, result, number of tests, skips, flakes and place of the error per job. Provide cleaned JUnit, coverage, Playwright, performance and scan reports, also after errors. Successful test reports 7 days, error diagnoses 14 days, temporary artifacts 3 days, as far as the repository policies allow this. No real accounts, user pictures, session tokens or uncleaned network traces.
- Plan regular full checks and security scans of the default branch. Report recurring errors in a summary. An optional manual live AI test needs its own test data, explicit activation and a cost limit. It is separate from the regular gate.

## 9. Acceptance of the Pipeline Itself

Automate a contract test for the workflow graph. Check triggers, direct and transitive dependencies, the ban on early publications, complete matrix reports, unique check names and minimal permissions. Verify the gate decision with synthetic results. Create errors only in isolated test fixtures or authorised test PRs.

| Introduced error | Expected result |
| --- | --- |
| Lint, types, translation or secret scan faulty | No approval for application tests or build |
| Unit test fails, number of tests is zero or coverage report is missing | No production build |
| Migration broken only for an upgrade | No production build in spite of a green new installation |
| Wrong build SHA or corrupt artifact download | Browser check stops, no image |
| Browser shard is missing, screenshot differs or a retry rescues a test | No image |
| Container does not start or scan is incomplete | No publication |
| Required job is missing, skipped, cancelled or unknown | Gate cannot succeed |
| PR run cancelled, gate removed or name changed | Protected merge stays blocked |
| Fork PR or Dependabot | Complete CI without release access |
| PR green, merge group red | No merge |
| Tag points to another commit or digest differs | No approval of the release |
| Old release finishes after a new one | latest and production state are not set back |
| Deployment unhealthy, schema incompatible | Stop and clear restoration instructions |

### Handover

Deliver the workflows, reusable scripts, tests, PR template, dependency configuration and a ruleset template that fits the project. Document installation, local reproduction, error diagnosis, necessary secrets per environment and the release and rollback procedure. Extend existing project documentation where necessary and keep the existing rules.

Give the real status per area. Distinguish implemented, passed locally, passed in GitHub and open. Name missing permissions, pending rulesets and risks explicitly. A local gate test confirms neither branch protection nor a real deployment.

## References for the Implementation

- [GitHub · Required status checks and merge queue](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/collaborating-on-repositories-with-code-quality-features/troubleshooting-required-status-checks)
- [GitHub · needs context](https://docs.github.com/en/actions/reference/workflows-and-actions/contexts#needs-context)
- [GitHub · Secure use of Actions](https://docs.github.com/en/actions/reference/security/secure-use)
- [GitHub · Code Scanning Merge Protection](https://docs.github.com/en/code-security/concepts/code-scanning/merge-protection)
- [GitHub · Artifact Attestations](https://docs.github.com/en/actions/how-tos/secure-your-work/use-artifact-attestations/use-artifact-attestations)
- [Playwright · Test configuration](https://playwright.dev/docs/api/class-testconfig)
