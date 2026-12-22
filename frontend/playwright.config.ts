import { defineConfig } from "@playwright/test";

const PORT = 8100;
const STAND_IN = 9009;
const provider = `http://127.0.0.1:${STAND_IN}`;

/* The built site, served by the real back end. Only the providers are pretend.
   Run `npm run build` first. */
export default defineConfig({
  testDir: "e2e",
  timeout: 20_000,
  fullyParallel: true,
  workers: 3,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    actionTimeout: 8000,
    screenshot: "only-on-failure",
    trace: process.env.CI ? "retain-on-failure" : "off",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 800 } } },
    { name: "mobile", use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
  ],
  webServer: [
    {
      command: "node e2e/stand-in.mjs",
      env: { STAND_IN_PORT: String(STAND_IN) },
      url: `${provider}/calls`,
      reuseExistingServer: false,
    },
    {
      command: `uv run uvicorn app.main:create_app --factory --port ${PORT} --no-access-log`,
      cwd: "../backend",
      env: {
        STATIC_DIR: "../frontend/out",
        NVIDIA_API_KEY: "nvapi-owner-test",
        ACCESS_CODE: "friends-only-code",
        TRUSTED_IP_HEADER: "x-visitor",
        GEMINI_BASE_URL: `${provider}/gemini`,
        NVIDIA_CHAT_BASE_URL: `${provider}/nvidia`,
        NVIDIA_IMAGE_BASE_URL: `${provider}/nvidia/image`,
      },
      url: `http://127.0.0.1:${PORT}/health`,
      reuseExistingServer: false,
    },
  ],
});
