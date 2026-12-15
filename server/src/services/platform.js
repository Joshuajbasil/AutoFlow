import { Bucket, Audit, Token } from "../models/platform.js";
import { User, Workshop } from "../models/index.js";
import { createHash, randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import { HttpError } from "../utils/errors.js";
const hash = (s) => createHash("sha256").update(s).digest("hex");
export function store(config, name) {
  if (config.NODE_ENV === "test") return {};
  return {
    store: {
      prefix: name,
      init(options) {
        this.window = options.windowMs;
      },
      key(key) {
        return (
          name + ":" + hash(key) + ":" + Math.floor(Date.now() / this.window)
        );
      },
      async increment(key) {
        const resetTime = new Date(
          (Math.floor(Date.now() / this.window) + 1) * this.window,
        );
        const result = await Bucket.findOneAndUpdate(
          { _id: this.key(key) },
          { $inc: { hits: 1 }, $set: { expires: resetTime } },
          { upsert: true, returnDocument: "after" },
        );
        return { totalHits: result.hits, resetTime: result.expires };
      },
      async decrement(key) {
        await Bucket.updateOne({ _id: this.key(key) }, { $inc: { hits: -1 } });
      },
      async resetKey(key) {
        await Bucket.deleteOne({ _id: this.key(key) });
      },
    },
  };
}
export function audit(req, res, next) {
  if (req.method !== "GET" && req.method !== "OPTIONS")
    res.once("finish", () => {
      const entry = {
        workshop: req.workshopId,
        actor: req.user?._id,
        action: req.method + " " + req.path.slice(0, 160),
        status: res.statusCode,
        requestId: req.id,
      };
      if (res.statusCode >= 500)
        console.error(JSON.stringify({ ...entry, kind: "server-error" }));
      if (entry.workshop)
        Audit.create(entry).catch(() =>
          console.error("Audit write failed", req.id),
        );
    });
  next();
}
export async function sendLink(config, user, purpose) {
  const raw = randomBytes(32).toString("hex");
  const url = config.CLIENT_ORIGIN + "/access/" + purpose + "#" + raw;
  const workshop = await Workshop.findById(user.workshop);
  await Token.create({
    user: user._id,
    digest: hash(raw),
    purpose,
    version: user.tokenVersion,
    expires: new Date(Date.now() + 1800000),
  });
  const subject =
    purpose === "reset" ? "Reset your password" : "Verify your email";
  if (config.SMTP_URL) {
    await nodemailer
      .createTransport(config.SMTP_URL)
      .sendMail({
        from: config.MAIL_FROM,
        to: user.email,
        subject: "AutoFlow · " + subject,
        text:
          workshop.name +
          " (" +
          workshop.slug +
          ")\n" +
          subject +
          " within 30 minutes:\n" +
          url,
      });
  } else if (config.NODE_ENV === "development") {
    const { mkdir, writeFile } = await import("node:fs/promises");
    const dir = new URL("../../../.local/mail/", import.meta.url);
    await mkdir(dir, { recursive: true });
    await writeFile(
      new URL(hash(user.id + purpose) + ".txt", dir),
      subject + " · " + user.email + "\n" + url,
    );
  } else if (config.NODE_ENV === "test") config.capture?.(url);
  else throw new HttpError(503, "Email delivery unavailable.");
}
export async function consume(raw, purpose) {
  const token = await Token.findOneAndDelete({
    digest: hash(raw),
    purpose,
    expires: { $gt: new Date() },
  });
  if (!token)
    throw new HttpError(
      400,
      "Link expired or already used. Request a new link.",
    );
  return { _id: token.user, active: true, tokenVersion: token.version };
}
