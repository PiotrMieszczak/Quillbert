import { defineConfig, devices } from "@playwright/test";

const API = "http://localhost:8100";
const APP = "http://localhost:4173";
const CI = Boolean(process.env.CI);

/** The end-to-end tests (ADR-0059): the built frontend and the real backend on a local Postgres,
 *  with stand-ins for Supabase, the model and the embedder in backend/tests/e2e. */
export default defineConfig({
  testDir: "tests/e2e",
  // Not *.spec.ts or *.test.ts, which Vitest would pick up.
  testMatch: "*.e2e.ts",
  fullyParallel: true,
  forbidOnly: CI,
  // A second try in CI records a trace; the report still marks the test as flaky.
  retries: CI ? 1 : 0,
  reporter: CI ? [["github"], ["html", { open: "never" }]] : [["list"]],
  use: { baseURL: APP, trace: CI ? "on-first-retry" : "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: [
    {
      command: `${process.env.E2E_PYTHON ?? ".venv/bin/python"} -m uvicorn tests.e2e.app:make --factory --port 8100`,
      cwd: "../backend",
      url: `${API}/api/v1/version`,
      env: {
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? "postgresql+psycopg://dm:dm@127.0.0.1:54329/dm_e2e",
        SUPABASE_URL: API,
        FILE_STORE_PATH: "/tmp/quillbert-e2e-files",
        // Word vectors are cruder than a real model's: any shared word should count.
        RETRIEVAL_FLOOR: "0.2",
        // Never a real model, whatever the shell has set.
        OPEN_ROUTER_API_KEY: "",
      },
    },
    {
      command: "npx vite build --outDir dist-e2e && npx vite preview --outDir dist-e2e --port 4173 --strictPort",
      url: APP,
      env: { API_URL: API, VITE_SUPABASE_URL: API, VITE_SUPABASE_PUBLISHABLE_KEY: "e2e" },
    },
  ],
});
