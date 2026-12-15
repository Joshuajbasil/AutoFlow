import mongoose from "mongoose";
import { gzipSync, gunzipSync } from "node:zlib";
import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { operations } from "../models/operations.js";
import { Workshop, User, CustomerProfile } from "../models/index.js";
const { EJSON } = mongoose.mongo.BSON;
const collections = [Workshop, User, CustomerProfile, ...operations]
  .filter((m) => !["AccountToken", "RateBucket"].includes(m.modelName))
  .map((m) => m.collection.name);
export async function snapshot(connection, secret) {
  if (!secret || secret.length < 32)
    throw Error("BACKUP_KEY must contain at least 32 characters");
  const data = {};
  await connection.transaction(
    async (session) => {
      for (const name of collections)
        data[name] = await connection.db
          .collection(name)
          .find({}, { session })
          .toArray();
    },
    { readConcern: { level: "snapshot" } },
  );
  const salt = randomBytes(16),
    iv = randomBytes(12);
  const cipher = createCipheriv(
    "aes-256-gcm",
    scryptSync(secret, salt, 32),
    iv,
  );
  const body = cipher.update(
    gzipSync(EJSON.stringify(data, { relaxed: false })),
  );
  return Buffer.concat([salt, iv, body, cipher.final(), cipher.getAuthTag()]);
}
export async function restore(target, secret, bytes) {
  if (
    !/^autoflow_restore_[a-z0-9_]+$/.test(target.databaseName) ||
    (await target.listCollections().toArray()).length
  )
    throw Error("Restore requires an empty autoflow_restore_* database");
  const cipher = createDecipheriv(
    "aes-256-gcm",
    scryptSync(secret, bytes.subarray(0, 16), 32),
    bytes.subarray(16, 28),
  );
  cipher.setAuthTag(bytes.subarray(-16));
  const data = EJSON.parse(
    gunzipSync(
      Buffer.concat([cipher.update(bytes.subarray(28, -16)), cipher.final()]),
    ).toString(),
    { relaxed: false },
  );
  for (const name of collections) {
    const rows = data[name];
    if (rows.length) await target.collection(name).insertMany(rows);
    if ((await target.collection(name).countDocuments()) !== rows.length)
      throw Error("Restore count mismatch");
  }
}
