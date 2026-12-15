import { Router } from "express";
import { z } from "zod";
import { authorize } from "../middleware/auth.js";
import { User, Workshop } from "../models/index.js";
import { Invoice, Payment, Part, Notification } from "../models/business.js";
import { Vehicle, RepairOrder } from "../models/operations.js";
import { Audit } from "../models/platform.js";
import { report } from "../services/reports.js";
import { parse } from "../services/workflow.js";
import { clock } from "../services/intake.js";
import { reconcile } from "../services/billing.js";
export function platform(config) {
  const router = Router(),
    admin = authorize("admin");
  router.get("/reports", admin, async (req, res) =>
    res.json(await report(await Workshop.findById(req.workshopId), req.query)),
  );
  router.get("/audit", admin, async (req, res) =>
    res.json(
      await Audit.find({ workshop: req.workshopId }).sort({ at: -1 }).limit(50),
    ),
  );
  router.patch("/preferences", async (req, res) => {
    const { alerts } = parse(z.strictObject({ alerts: z.boolean() }), req.body);
    await User.updateOne(
      { _id: req.user._id, workshop: req.workshopId },
      { $set: { alerts } },
    );
    res.json({ alerts });
  });
  router.post("/invoices/:id/reconcile", admin, async (req, res) =>
    res.json(await reconcile(config, req.workshopId, req.params.id)),
  );
  router.get("/overview", async (req, res) => {
    const workshop = req.workshopId,
      role = req.user.role;
    const shop = await Workshop.findById(workshop);
    const filter = {
      workshop,
      ...(role === "customer" ? { customer: req.user._id } : {}),
    };
    const mine = {
      ...filter,
      ...(role === "technician" ? { technician: req.user._id } : {}),
    };
    const { today } = clock(shop.timezone);
    const data = {
      name: shop.name,
      accent: shop.accent,
      verified: req.user.verified,
      alerts: req.user.alerts,
      unread: await Notification.countDocuments({
        workshop,
        recipient: req.user._id,
        readAt: null,
      }),
    };
    if (role === "admin") {
      data.settings = shop;
      data.low = await Part.countDocuments({
        workshop,
        $expr: { $lte: ["$quantity", "$low"] },
      });
      const receipts = await Payment.aggregate([
        {
          $match: {
            workshop,
            createdAt: { $gte: new Date(Date.now() - 48 * 3600000) },
          },
        },
        {
          $match: {
            $expr: {
              $eq: [
                {
                  $dateToString: {
                    format: "%Y-%m-%d",
                    date: "$createdAt",
                    timezone: shop.timezone,
                  },
                },
                today,
              ],
            },
          },
        },
        { $group: { _id: null, total: { $sum: "$amount" } } },
      ]);
      data.revenue = receipts[0]?.total || 0;
    }
    if (role !== "technician") {
      data.bills = await Invoice.find({
        ...filter,
        sent: true,
        $expr: { $gt: ["$total", "$paid"] },
      })
        .select("repair total paid due vehicle")
        .sort({ due: 1 });
      data.approvals = await RepairOrder.find({
        ...mine,
        stage: "Awaiting customer approval",
      }).select("issue");
    }
    if (role !== "admin")
      data.priorities = await RepairOrder.find({
        ...mine,
        status: "Checked in",
      })
        .sort({ due: 1 })
        .select("stage due issue")
        .limit(8);
    if (role === "technician")
      data.completed = await RepairOrder.countDocuments({
        ...mine,
        status: "Completed",
      });
    return res.json(data);
  });
  router.get("/search", async (req, res) => {
    const term = parse(z.string().trim().min(2).max(60), req.query.q);
    const expression = new RegExp(
      term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      "i",
    );
    const workshop = req.workshopId,
      tech = req.user.role === "technician";
    const scope = {
      workshop,
      ...(req.user.role === "customer" ? { customer: req.user._id } : {}),
    };
    const jobs = { ...scope, ...(tech ? { technician: req.user._id } : {}) };
    const rows = [];
    async function search(Model, filter, fields, label, path) {
      for (const item of await Model.find({
        ...filter,
        $or: fields.map((k) => ({ [k]: expression })),
      }).limit(8))
        rows.push({ label: label(item), path: path(item) });
    }
    await search(
      Vehicle,
      {
        ...scope,
        ...(tech
          ? { _id: { $in: await RepairOrder.distinct("vehicle", jobs) } }
          : {}),
      },
      ["plate", "make", "model", "vin"],
      (v) => v.make + " " + v.model + " · " + v.plate,
      (v) => "/vehicles/" + v.id,
    );
    await search(
      RepairOrder,
      jobs,
      ["issue", "stage"],
      (j) => j.issue,
      (j) => "/repairs/" + j.id,
    );
    if (!tech)
      await search(
        Invoice,
        { ...scope, ...(req.user.role === "customer" ? { sent: true } : {}) },
        ["number", "vehicle"],
        (b) => b.number,
        (b) => "/repairs/" + b.repair,
      );
    if (req.user.role === "admin")
      await search(
        User,
        { workshop, role: "customer" },
        ["name", "email", "phone"],
        (u) => u.name + " · " + u.email,
        (u) => "/customers/" + u.id,
      );
    res.json(rows);
  });
  return router;
}
