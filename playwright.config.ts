import { defineConfig, devices } from "@playwright/test";

const web = "http://localhost:3000";
const mobile = "http://localhost:3001";

export default defineConfig({
  testDir: "tests/e2e",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: web,
    channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
  },
  webServer: [
    {
      command: "npm run dev:web",
      env: { EDUPULSE_MOBILE_ORIGINS: mobile, EDUPULSE_DEMO_MODE: "true" },
      url: web,
      timeout: 120_000,
    },
    {
      command: "npm run dev:mobile",
      env: { NEXT_PUBLIC_API_BASE_URL: web, EDUPULSE_DEMO_MODE: "true" },
      url: mobile,
      timeout: 120_000,
    },
  ],
});
