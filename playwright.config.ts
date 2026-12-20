import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
export const E2E_DATABASE_URL =
  process.env.E2E_DATABASE_URL ?? "postgresql://app:app@localhost:5432/portfolio_e2e";
/** Uploaded files during tests; emptied before each run. */
export const E2E_STORAGE_DIR = process.env.E2E_STORAGE_DIR ?? "test-results/.storage-e2e";
/** Stand-in map files (not a real map) for the map route tests. */
export const E2E_MAP_DIR = process.env.E2E_MAP_DIR ?? "test-results/.mapdata-e2e";
const baseURL = `http://localhost:${PORT}`;

/**
 * Acceptance tests. They run against a production build of the app and a
 * separate database (portfolio_e2e) that is reset and seeded before each run.
 */
export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "tests/support/playwright-global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "off",
    locale: "ar-SA",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: `npm run build && npm run start -- -p ${PORT}`,
    url: `${baseURL}/login`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    env: {
      DATABASE_URL: E2E_DATABASE_URL,
      BETTER_AUTH_URL: baseURL,
      BETTER_AUTH_SECRET: "e2e-only-secret-0123456789abcdef0123456789",
      NEXT_TELEMETRY_DISABLED: "1",
      STORAGE_DIR: E2E_STORAGE_DIR,
      MAP_DATA_DIR: E2E_MAP_DIR,
      // Calendar links are never downloaded in tests: an invented calendar is made from the link.
      CALENDAR_SOURCE: "sample",
    },
  },
});
