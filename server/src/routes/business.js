import { Router } from "express";
import { z } from "zod";
import {
  Part,
  Movement,
  Report,
  Estimate,
  Invoice,
  Payment,
  Notification,
  Note,
} from "../models/business.js";
import { RepairOrder, Vehicle } from "../models/operations.js";
import { Workshop } from "../models/index.js";
import { authorize } from "../middleware/auth.js";
import { id } from "../validators/operations.js";
import { requireRecord, clock, check, write } from "../services/intake.js";
import { workflow, parse, cents } from "../services/workflow.js";
import {
  summary,
  checkout,
  credit,
  enabled,
  pdf,
} from "../services/billing.js";
const admin = authorize("admin"),
  desk = authorize("admin", "customer");
const label = z.string().trim().min(1).max(100);
const qty = z.number().int().min(0).max(1000000);
const product = z.strictObject({
  name: label,
  sku: label.toUpperCase(),
  supplier: label,
  category: label,
  cost: cents,
  price: cents,
  low: qty,
});
const scope = (req) => ({
  workshop: req.workshopId,
  ...(req.user.role === "customer" ? { customer: req.user._id } : {}),
});
const alertScope = (req) => ({
  workshop: req.workshopId,
  recipient: req.user._id,
});
function job(req) {
  return RepairOrder.findOne({
    ...scope(req),
    _id: req.params.id,
    ...(req.user.role === "technician" ? { technician: req.user._id } : {}),
  }).then(requireRecord);
}
function stock(workshop, admin) {
  return Part.find({ workshop })
    .select(admin ? "" : "name sku quantity price")
    .sort({ name: 1 });
}
export function businessRouter(config) {
  const r = Router();
  r.param("id", (req, res, next, value) => {
    parse(id, value);
    next();
  });
  r.get("/notifications", async (req, res) => {
    const page = parse(
      z.coerce.number().int().min(1).max(10000),
      req.query.page || 1,
    );
    res.json({
      rows: await Notification.find(alertScope(req))
        .sort({ _id: -1 })
        .skip((page - 1) * 30)
        .limit(30),
      unread: await Notification.countDocuments({
        ...alertScope(req),
        readAt: null,
      }),
    });
  });
  r.patch("/notifications/:id", async (req, res) => {
    requireRecord(
      await Notification.findOneAndUpdate(
        { ...alertScope(req), _id: req.params.id },
        { $set: { readAt: new Date() } },
      ),
    );
    res.sendStatus(204);
  });
  r.get("/parts", admin, async (req, res) => {
    const page = parse(
      z.coerce.number().int().min(1).max(10000),
      req.query.page || 1,
    );
    res.json({
      parts: await stock(req.workshopId, true),
      movements: await Movement.find({ workshop: req.workshopId })
        .sort({ _id: -1 })
        .skip((page - 1) * 30)
        .limit(30),
    });
  });
  for (const mode of ["new", "edit", "adjust"]) {
    r.post(
      mode === "new" ? "/parts" : "/parts/:id/" + mode,
      admin,
      async (req, res) => {
        const shape =
          mode === "new"
            ? product.extend({ quantity: qty })
            : mode === "edit"
              ? product
              : z.strictObject({
                  delta: z
                    .number()
                    .int()
                    .min(-1000000)
                    .max(1000000)
                    .refine(Boolean),
                  reason: label,
                });
        const data = parse(shape, req.body);
        const workshop = req.workshopId;
        res.json(
          await write(workshop, async () => {
            const p =
              mode === "new"
                ? new Part({ ...data, workshop })
                : requireRecord(
                    await Part.findOne({ _id: req.params.id, workshop }),
                  );
            if (mode === "edit") Object.assign(p, data);
            if (mode === "adjust") p.quantity += data.delta;
            check(p.quantity >= 0, "Not enough units on hand.");
            check(
              !(await Part.exists({
                workshop,
                sku: p.sku,
                _id: { $ne: p._id },
              })),
              "SKU already exists.",
            );
            await p.save();
            if (mode !== "edit")
              await Movement.create({
                workshop,
                part: p._id,
                actor: req.user._id,
                delta: data.delta ?? p.quantity,
                reason: data.reason || "Opening stock",
              });
            return p;
          }),
        );
      },
    );
  }
  r.get("/repairs/:id", async (req, res) => {
    const j = await job(req);
    const { workshop, customer } = j;
    const base = { workshop, repair: j._id, customer };
    const role = req.user.role,
      staff = role !== "customer",
      finance = role !== "technician";
    const shop = await Workshop.findById(workshop);
    const { today } = clock(shop.timezone);
    const invoice = finance
      ? await Invoice.findOne({ ...base, ...(staff ? {} : { sent: true }) })
      : null;
    const estimates = await Estimate.find(base).sort({ version: -1 });
    res.json({
      job: j,
      car: await Vehicle.findOne({ workshop, customer, _id: j.vehicle }),
      today,defaults:{laborRate:shop.laborRate,taxBps:shop.taxBps,terms:shop.terms},
      reports: await Report.find(base).sort({ _id: -1 }),
      notes: staff
        ? await Note.find({ workshop, repair: j._id })
            .populate({ path: "author", match: { workshop }, select: "name" })
            .sort({ _id: -1 })
        : [],
      estimates: finance ? estimates : [],
      approvedParts:
        estimates[0]?.status === "Approved"
          ? estimates[0].lines.filter((l) => l.part)
          : [],
      parts: staff ? await stock(workshop, role === "admin") : [],
      invoice: invoice ? summary(invoice, today) : null,
      payments: invoice
        ? await Payment.find(base).select("amount method createdAt")
        : [],
      stripe: enabled(config),
    });
  });
  r.post("/repairs/:id/:action", async (req, res) => {
    await write(req.workshopId, async (shop, now) =>
      workflow(await job(req), req.user, req.params.action, req.body, now),
    );
    res.sendStatus(204);
  });
  const bills = (req) => ({
    ...scope(req),
    ...(req.user.role === "customer" ? { sent: true } : {}),
  });
  r.get("/invoices", desk, async (req, res) => {
    const page = parse(
      z.coerce.number().int().min(1).max(10000),
      req.query.page || 1,
    );
    const { today } = clock((await Workshop.findById(req.workshopId)).timezone);
    const rows = await Invoice.find(bills(req))
      .sort({ _id: -1 })
      .skip((page - 1) * 30)
      .limit(30);
    res.json(rows.map((b) => summary(b, today)));
  });
  r.get("/invoices/:id/pdf", desk, async (req, res) => {
    const b = requireRecord(
      await Invoice.findOne({ ...bills(req), _id: req.params.id }),
    );
    const shop = await Workshop.findById(req.workshopId);
    pdf(
      res,
      summary(b, clock(shop.timezone).today),
      shop,
      await Payment.find({ workshop: req.workshopId, invoice: b._id }),
      req.query.download === "1",
    );
  });
  r.post("/invoices/:id/payments", admin, async (req, res) => {
    const data = parse(
      z.strictObject({
        amount: cents,
        method: z.enum(["Cash", "Check", "Bank transfer"]),
        key: z.uuid(),
      }),
      req.body,
    );
    await write(req.workshopId, async () => {
      const b = requireRecord(
        await Invoice.findOne({ ...scope(req), _id: req.params.id }),
      );
      const key = b.id + ":" + data.key;
      if (await Payment.exists({ key })) return;
      check(!b.pending, "Wait for Stripe checkout to finish or expire.");
      await credit(b, data.amount, data.method, key, req.user._id);
    });
    res.sendStatus(204);
  });
  r.post("/invoices/:id/checkout", authorize("customer"), async (req, res) => {
    const url = await write(req.workshopId, async () =>
      checkout(
        config,
        requireRecord(
          await Invoice.findOne({ ...bills(req), _id: req.params.id }),
        ),
      ),
    );
    res.json({ url });
  });
  return r;
}
