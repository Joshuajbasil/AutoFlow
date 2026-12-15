import { Router } from "express";
import mongoose from "mongoose";
import bcrypt from "bcrypt";
import { z } from "zod";
import { Workshop, User } from "../models/index.js";
import { registerSchema, validate } from "../validators/auth.js";
import { sendLink, consume } from "../services/platform.js";
import { createAccount } from "../services/accounts.js";
import { HttpError } from "../utils/errors.js";
export function access(config, sensitive) {
  const router = Router();
  router.post(
    "/auth/onboard",
    sensitive,
    validate(
      registerSchema.extend({
        workshopName: z.string().trim().min(2).max(100),
        timezone: z
          .string()
          .refine(
            (t) =>
              Intl.supportedValuesOf("timeZone").includes(t) || t === "UTC",
          ),
      }),
    ),
    async (req, res) => {
      const { workshopName, workshopSlug, timezone, ...input } = req.validated;
      if (await Workshop.exists({ slug: workshopSlug }))
        throw new HttpError(409, "Choose a different workshop code.");
      const user = await mongoose.connection.transaction(async () => {
        const shop = await Workshop.create({
          name: workshopName,
          slug: workshopSlug,
          timezone,
        });
        return createAccount({ ...input, role: "admin", workshop: shop._id });
      });
      req.workshopId = user.workshop;
      req.user = user;
      await sendLink(config, user, "verify");
      res
        .status(201)
        .json({
          message:
            "Workshop created. Verify your email and sign in with your new workshop code.",
        });
    },
  );
  for (const purpose of ["reset", "verify"]) {
    router.post(
      "/auth/request-" + purpose,
      sensitive,
      validate(registerSchema.pick({ email: true, workshopSlug: true })),
      async (req, res) => {
        const shop = await Workshop.findOne({
          slug: req.validated.workshopSlug,
        });
        const user =
          shop &&
          (await User.findOne({
            workshop: shop._id,
            email: req.validated.email,
            active: true,
          }).select("+tokenVersion"));
        if (user)
          sendLink(config, user, purpose).catch(() =>
            console.error("Delivery failed", req.id),
          );
        res.json({
          message:
            "If the account exists, a link will be sent. It expires in 30 minutes.",
        });
      },
    );
    const schema = z.strictObject({
      token: z.string().regex(/^[a-f0-9]{64}$/),
      ...(purpose === "reset"
        ? { password: registerSchema.shape.password }
        : {}),
    });
    router.post(
      "/auth/" + purpose,
      sensitive,
      validate(schema),
      async (req, res) => {
        const filter = await consume(req.validated.token, purpose);
        const change =
          purpose === "reset"
            ? {
                $set: {
                  passwordHash: await bcrypt.hash(req.validated.password, 12),
                  verified: true,
                },
                $inc: { tokenVersion: 1 },
              }
            : { $set: { verified: true } };
        const user = await User.findOneAndUpdate(filter, change);
        if (!user) throw new HttpError(400, "Link no longer valid.");
        req.user = user;
        req.workshopId = user.workshop;
        res.json({
          message:
            purpose === "reset"
              ? "Password updated. Sign in again."
              : "Email verified. You can sign in.",
        });
      },
    );
  }
  return router;
}
