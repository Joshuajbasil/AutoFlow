import mongoose from "mongoose";
const { Schema, model } = mongoose;
const audit = new Schema({
  workshop: Schema.Types.ObjectId,
  actor: Schema.Types.ObjectId,
  action: String,
  status: Number,
  requestId: String,
  at: { type: Date, default: Date.now },
});
audit.index({ workshop: 1, at: -1 });
export const Audit = model("Audit", audit);
const limit = new Schema({ _id: String, hits: Number, expires: Date });
limit.index({ expires: 1 }, { expireAfterSeconds: 0 });
export const Bucket = model("RateBucket", limit);
const token = new Schema({
  user: Schema.Types.ObjectId,
  digest: { type: String, unique: true },
  purpose: String,
  expires: Date,
  version: Number,
});
token.index({ expires: 1 }, { expireAfterSeconds: 0 });
export const Token = model("AccountToken", token);
export const platform = [Audit, Bucket, Token];
