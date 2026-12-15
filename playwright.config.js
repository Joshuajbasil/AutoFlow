const { defineConfig } = require("@playwright/test");
const { randomBytes } = require("node:crypto");
process.env.E2E_PASSWORD ||= randomBytes(18).toString("hex");
module.exports = defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: "http://127.0.0.1:4199",
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: {
    command: "node server/scripts/preview.js",
    url: "http://127.0.0.1:4199/api/health",
    timeout: 180000,
  },
});
