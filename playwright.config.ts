import { defineConfig, devices } from "@playwright/test";
import { config as loadEnvironment } from "dotenv";

loadEnvironment({ path: ".env" });

export default defineConfig({
  testDir: "./apps/web/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL: "http://localhost:3000",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command:
        'pnpm --filter "./packages/**" build && pnpm --parallel --filter @kroybikroy/api --filter @kroybikroy/worker dev',
      url: "http://localhost:4000/api/v1/health",
      timeout: 120_000,
      reuseExistingServer: true,
    },
    {
      command: "pnpm --filter @kroybikroy/web build && pnpm --filter @kroybikroy/web start",
      env: { ...process.env, NODE_ENV: "production" },
      url: "http://localhost:3000",
      timeout: 300_000,
      reuseExistingServer: true,
    },
  ],
});
