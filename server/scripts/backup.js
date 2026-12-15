import { snapshot, restore } from "../src/services/backup.js";
import { loadConfig } from "../src/config/env.js";
import mongoose from "mongoose";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
try {
  await mongoose.connect(loadConfig().MONGODB_URI, {
    autoIndex: false,
    autoCreate: false,
  });
  const dir = resolve(process.env.BACKUP_DIR || "../.local/backups");
  const [mode, file, database] = process.argv.slice(2);
  if (mode === "restore") {
    await restore(
      mongoose.connection.getClient().db(database),
      process.env.BACKUP_KEY,
      await readFile(resolve(dir, file)),
    );
    console.log("Restored and verified collection counts", database);
  } else {
    await mkdir(dir, { recursive: true });
    const path = resolve(dir, Date.now() + ".afb");
    await writeFile(
      path,
      await snapshot(mongoose.connection, process.env.BACKUP_KEY),
      { flag: "wx", mode: 0o600 },
    );
    console.log("Encrypted backup saved", path);
  }
} finally {
  await mongoose.disconnect();
}
