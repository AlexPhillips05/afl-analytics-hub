import { defineConfig, devices } from "@playwright/test";

// End-to-end smoke tests against the real API: start it first (cd backend && uvicorn app.main:app).
// Playwright 1.64.1 matches the Chromium already cached on the dev machine (npx playwright install chromium otherwise).
const PORT = 3200;

export default defineConfig({
  testDir: "./e2e",
  testIgnore: "**/standin/**",                                // npm run test:e2e:trades
  use: { baseURL: `http://localhost:${PORT}` },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "phone", use: { ...devices["Pixel 7"] } },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT}`,
    url: `http://localhost:${PORT}/about`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
