# Testing

All commands run in the folder of the repository, after the steps in [Local development](local-development.md).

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
| `pnpm ci:quick` | Fast check of your own change before a push |
| `pnpm ci:full` | All 15 jobs of the pipeline as on GitHub, see [ci-cd.md](ci-cd.md) |

`node ops/stack.mjs up` starts the Coolify file locally on `http://localhost:3300`, `down` removes it. `test:e2e`, `test:ops` and `test:perf` need the image `garderobe:0.1.0`.

What is reached, missed or not yet tested, with evidence: [status.md](status.md). Scripts for tests with people and devices: [test-plan.md](test-plan.md).

## Which test for which change

| Change | At least |
| --- | --- |
| Texts, documents | `pnpm i18n:check`, `pnpm docs:check` |
| Rules, parsing, AI answers | A unit test in `tests/unit` |
| Tables, permissions, queries | A test in `tests/db` |
| A route or a Server Action | A test in `tests/integration` |
| A new or changed flow in the browser | `tests/e2e`, and screenshots in the pull request |
| A fixed error | A test that fails without the repair |

The AI in the tests is a simulated provider (`tests/support/mock-provider.ts`). No test calls a real provider, and no test needs a key.
