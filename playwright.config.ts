import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:3917/sudoku-lab/";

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
    command: "vite preview --host 127.0.0.1 --port 3917 --strictPort --base /sudoku-lab/",
    url: baseURL,
    reuseExistingServer: false,
  },
});
