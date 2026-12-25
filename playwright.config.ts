import { defineConfig, devices } from "@playwright/test";

const web = "http://localhost:3300";
const mobile = "http://localhost:3301";

export default defineConfig({
  testDir: "tests/e2e",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: web,
    channel: process.env.PLAYWRIGHT_CHROMIUM_CHANNEL,
  },
  webServer: [
    {
      command: "npm run dev --workspace apps/web -- --hostname localhost --port 3300",
      env: { EDUPULSE_MOBILE_ORIGINS: mobile, EDUPULSE_PASSWORD_HOOK_VERIFIED: "false", EDUPULSE_DEMO_MODE: "true", EDUPULSE_E2E_BUILD: "true" },
      url: web,
      timeout: 120_000,
    },
    {
      command: "npm run dev --workspace apps/mobile -- --hostname localhost --port 3301",
      env: { NEXT_PUBLIC_API_BASE_URL: web, EDUPULSE_DEMO_MODE: "true", EDUPULSE_E2E_BUILD: "true" },
      url: mobile,
      timeout: 120_000,
    },
  ],
});
