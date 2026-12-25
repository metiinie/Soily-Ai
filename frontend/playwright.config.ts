import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./tests/e2e",
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  timeout: 60_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000",
    trace: "on-first-retry",
    viewport: { width: 360, height: 800 },
  },
  projects: [
    {
      name: "mobile-chrome",
      use: { ...devices["Pixel 5"], viewport: { width: 360, height: 800 } },
    },
  ],
  ...(process.env.E2E_MANAGED === "1"
    ? {}
    : {
        webServer: [
          {
            command: "node ../backend/dist/server.js",
            cwd: "../backend",
            url: "http://127.0.0.1:4000/health",
            reuseExistingServer: !process.env.CI,
            timeout: 60_000,
          },
          {
            command: "node ./node_modules/next/dist/bin/next start -p 3000",
            url: "http://127.0.0.1:3000/login",
            reuseExistingServer: !process.env.CI,
            timeout: 120_000,
          },
        ],
      }),
});
