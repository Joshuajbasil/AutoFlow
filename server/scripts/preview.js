import { MongoMemoryReplSet } from "mongodb-memory-server";
import { binary } from "../src/config/devBinary.js";
import { randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { execFile } from "node:child_process";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
const port = Number(process.env.E2E_PORT || 4199);
const mongo = await MongoMemoryReplSet.create({ binary });
const config = {
  NODE_ENV: "test",
  MONGODB_URI: mongo.getUri(),
  JWT_SECRET: randomBytes(48).toString("hex"),
  CLIENT_ORIGIN: `http://127.0.0.1:${port}`,
  SERVE_CLIENT: "1",
};
await promisify(execFile)(process.execPath, ["server/scripts/seed.js"], {
  env: { ...process.env, ...config, SEED_PASSWORD: process.env.E2E_PASSWORD },
});
await mongoose.connect(config.MONGODB_URI);
const app = createApp(config).listen(port, "127.0.0.1");
process.on("SIGTERM", async () => {
  app.close();
  await mongoose.disconnect();
  await mongo.stop();
  process.exit();
});
