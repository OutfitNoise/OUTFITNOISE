import path from "node:path";
import { defineConfig } from "vitest/config";

const alias = {
  "@": path.resolve(import.meta.dirname),
  // The marker package throws outside the React Server bundler; tests run the same code in plain Node.
  "server-only": path.resolve(import.meta.dirname, "tests/support/empty.ts"),
};
/** Product code that runs on the server; the interface is tested in the browser, see playwright.config.ts. The pipeline scripts in ci/ and ops/ drive Docker, registries and browsers; tests/ci and the pipeline run prove them. */
export const COVERED = ["lib/**/*.ts", "i18n/**/*.ts", "app/api/**/*.ts", "app/actions/**/*.ts", "themes/**/*.ts", "proxy.ts", "scripts/*.mjs"];
const database = { globalSetup: ["tests/support/test-database.ts"], setupFiles: ["tests/support/db-env.ts"], fileParallelism: false, testTimeout: 60_000 };

export default defineConfig({
  test: {
    // Fixed time zone and language, so that dates and sorting do not depend on the machine.
    env: { TZ: "Europe/Berlin", LANG: "de_DE.UTF-8" },
    coverage: { provider: "v8", include: COVERED, exclude: ["**/*.d.ts", "**/*.d.mts", "scripts/make-icons.mjs", "scripts/dev*.mjs"], reporter: ["text-summary", "json", "json-summary", "lcov"], reportsDirectory: "reports/ci/coverage" },
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"], testTimeout: 120_000 } },
      { resolve: { alias }, test: { name: "db", include: ["tests/db/**/*.test.ts"], ...database } },
      // API, sign-in, storage, AI contracts, both installations and the pipeline itself. Needs Docker for the database.
      { resolve: { alias }, test: { name: "integration", include: ["tests/integration/**/*.test.ts", "tests/ci/**/*.test.ts"], ...database, testTimeout: 120_000 } },
    ],
  },
});
