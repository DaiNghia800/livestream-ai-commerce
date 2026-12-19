import { defineConfig, devices } from "@playwright/test";

// E2E THẬT (M11.6): không stub API, gọi Commerce + Postgres local.
// Chạy tay ngoài CI – cách dựng môi trường ở docs/30-test-execution/e2e/README.md.
// `npm test` (CI) dùng playwright.config.ts với testDir ./tests nên không nhặt thư mục này.
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  // Không retry: ca phải xanh ngay lần đầu, nếu không "3 lần liên tiếp" mất ý nghĩa.
  retries: 0,
  timeout: 60_000,
  forbidOnly: true,
  outputDir: process.env.E2E_OUTPUT_DIR ?? "test-results/e2e",
  use: {
    baseURL: "http://localhost:3100",
    trace: "on",
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  projects: [{ name: "desktop", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run start -- --port 3100",
    cwd: __dirname,
    url: "http://localhost:3100",
    reuseExistingServer: false,
    env: { NODE_OPTIONS: "--max-old-space-size=4096" },
  },
});
