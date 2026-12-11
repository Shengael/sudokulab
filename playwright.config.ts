import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3917";

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: { baseURL, trace: "retain-on-failure" },
  projects: [
    { name: "e2e", testMatch: "e2e/**/*.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "ui-chromium", testMatch: "ui/**/*.spec.ts", use: { ...devices["Desktop Chrome"] } },
    { name: "ui-webkit", testMatch: "ui/**/*.spec.ts", use: { ...devices["iPhone 13 mini"] } },
  ],
  webServer: {
    command: "node src/server/main.ts",
    url: `${baseURL}/health`,
    env: {
      HOST: "127.0.0.1", PORT: "3917", DATABASE_PATH: ":memory:",
      MCP_TOKEN: "sudoku-e2e-token-local-only", WEB_PASSWORD: "", PUBLIC_ORIGIN: "",
    },
    reuseExistingServer: false,
  },
});
