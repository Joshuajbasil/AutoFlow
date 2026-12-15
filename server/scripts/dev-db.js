import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";

const client = new mongoose.mongo.MongoClient("mongodb://127.0.0.1:27017", {
  directConnection: true,
  serverSelectionTimeoutMS: 2000,
});
let existing;
try {
  existing = await client.db("admin").command({ hello: 1 });
} catch (error) {
  if (!error.message.includes("ECONNREFUSED")) {
    console.error("Cannot verify MongoDB on port 27017.", error.message);
    process.exitCode = 1;
  }
} finally {
  await client.close();
}
if (existing?.setName === "autoflow" && existing.isWritablePrimary) {
  console.log("AutoFlow MongoDB is already running on port 27017. No restart needed.");
  process.exit(0);
}
if (existing || process.exitCode) {
  console.error("Check port 27017. AutoFlow needs a writable autoflow replica set.");
  process.exit(1);
}

// A real, disk-backed mongod for local development when MongoDB is not installed.
// The helper downloads the binary on first use; data persists under .local/mongodb.
const dbPath = fileURLToPath(new URL("../../.local/mongodb", import.meta.url));
await mkdir(dbPath, { recursive: true });
import {binary} from '../src/config/devBinary.js'
const mongo = await MongoMemoryReplSet.create({
  binary,
  instanceOpts: [{ port: 27017, dbPath }],
  replSet: {
    name: "autoflow",
    count: 1,
    ip: "127.0.0.1",
    storageEngine: "wiredTiger",
    dbName: "autoflow",
  },
});
console.log(`Development MongoDB: ${mongo.getUri("autoflow")}`);
console.log("Data persists in .local/mongodb. Keep this terminal open.");
const shutdown = async () => {
  await mongo.stop({ doCleanup: false });
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
