import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const downloadDir = fileURLToPath(
  new URL(
    "../../../node_modules/.cache/mongodb-memory-server",
    import.meta.url,
  ),
);
const cached = join(downloadDir, "mongod-x64-win32-7.0.24.exe");
export const binary = {
  version: "7.0.24",
  downloadDir,
  ...(process.platform === "win32" && existsSync(cached)
    ? { systemBinary: cached }
    : {}),
};
