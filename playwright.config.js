const { defineConfig } = require("@playwright/test");
const { randomBytes } = require("node:crypto");
process.env.E2E_PASSWORD ||= randomBytes(18).toString("hex");
const baseURL = `http://127.0.0.1:${process.env.E2E_PORT || 4199}`;
module.exports = defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL,
    screenshot: "only-on-failure",
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: {
    command: "node server/scripts/preview.js",
    env: { E2E_PASSWORD: process.env.E2E_PASSWORD },
    url: baseURL + "/api/health",
    timeout: 180000,
  },
});
