import { config } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

// The tests use the local Supabase stack, like the app. Run `npm run db:start` first.
config({ path: ".env.local", quiet: true });

export default defineConfig({
  testDir: "e2e",
  // Tests share the local database, so run them one at a time.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "laptop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  // Uses the dev server if it's already running, otherwise starts one.
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000/login",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
