import { defineConfig } from "@playwright/test";
const remote = process.env.PUBLIC_SITE;
export default defineConfig({
  testMatch: "**/*.spec.ts",
  timeout: 45000,
  workers: 1,
  use: {
    baseURL: remote || "http://127.0.0.1:4173/promoproof/",
    launchOptions: { executablePath: process.env.PW_BROWSER },
    viewport: { width: 1440, height: 960 },
    screenshot: "only-on-failure",
  },
  webServer: remote
    ? undefined
    : {
        command: "npx vite preview --host 127.0.0.1 --port 4173",
        url: "http://127.0.0.1:4173/promoproof/",
      },
});
