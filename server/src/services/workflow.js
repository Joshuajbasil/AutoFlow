import { z } from "zod";
import { id } from "../validators/operations.js";
import {
  Part,
  Movement,
  Report,
  Estimate,
  Note,
  Invoice,
} from "../models/business.js";
import { Vehicle, Appointment } from "../models/operations.js";
import { User } from "../models/index.js";
import { check, requireRecord } from "./intake.js";
import { notify } from "./notify.js";
import { HttpError } from "../utils/errors.js";
export const cents = z.number().int().min(0).max(99999999);
const text = z.string().trim().min(1).max(1500);
const items = z
  .array(
    z.strictObject({ part: id, qty: z.number().int().positive().max(1000) }),
  )
  .max(30)
  .refine(
    (rows) => new Set(rows.map((r) => r.part)).size === rows.length,
    "Combine duplicate parts",
  );
const hours = z.number().positive().max(1000).multipleOf(0.01);
export const actions = {
  rework: z.strictObject({ text }),
  note: z.strictObject({ text }),
  diagnose: z.strictObject({
    findings: text,
    recommendation: text,
    hours,
    parts: items,
  }),
  estimate: z.strictObject({
    labor: text.max(120),
    hours,
    rate: cents,
    parts: items,
    discount: cents,
    bps: z.number().int().min(0).max(10000),
  }),
  decide: z.strictObject({ estimate: id, approve: z.boolean() }),
  advance: z.strictObject({ stage: text }),
  draft: z.strictObject({ due: z.iso.date() }),
  send: z.strictObject({}),
  pickup: z.strictObject({ name: text.max(100) }),
};
export function parse(shape, input) {
  const result = shape.safeParse(input);
  if (!result.success)
    throw new HttpError(
      400,
      result.error.issues
        .map((i) => i.path.join(".") + " " + i.message)
        .join(", "),
    );
  return result.data;
}
export async function workflow(job, user, action, body, now) {
  if (!Object.hasOwn(actions, action))
    throw new HttpError(404, "Unknown action");
  const allowed = {
    customer: ["decide"],
    technician: ["rework", "note", "diagnose", "advance"],
    admin: [
      "rework",
      "note",
      "diagnose",
      "estimate",
      "advance",
      "draft",
      "send",
      "pickup",
    ],
  };
  if (!allowed[user.role].includes(action))
    throw new HttpError(403, "Action unavailable for this role.");
  const data = parse(actions[action], body);
  const { workshop, customer, technician, stage } = job;
  const base = { workshop, customer, repair: job._id };
  const car = requireRecord(
    await Vehicle.findOne({ workshop, customer, _id: job.vehicle }),
  );
  const bill = await Invoice.findOne(base);
  const latest = await Estimate.findOne(base).sort({ version: -1 });
  check(job.status !== "Completed", "Already collected.");
  let next = stage,
    message;
  const requireStage = (s) =>
    check(stage === s, "Stage changed. Refresh the order.");
  const getPart = async (part) =>
    requireRecord(await Part.findOne({ workshop, _id: part }));
  if (action === "note") {
    await Note.create({
      workshop,
      repair: job._id,
      author: user._id,
      text: data.text,
    });
    return;
  }
  if (action === "rework") {
    requireStage("Quality inspection");
    await Note.create({
      workshop,
      repair: job._id,
      author: user._id,
      text: "Inspection failed · " + data.text,
    });
    next = "Repair in progress";
  }
  if (action === "diagnose") {
    requireStage("Awaiting diagnosis");
    for (const item of data.parts) item.name = (await getPart(item.part)).name;
    await Report.create({ ...base, ...data, author: user._id });
    next = "Diagnosis completed";
  }
  if (action === "estimate") {
    check(
      [
        "Diagnosis completed",
        "Estimate rejected",
        "Awaiting customer approval",
      ].includes(stage),
      "Cannot revise an approved estimate.",
    );
    const lines = [
      {
        label: data.labor,
        qty: data.hours,
        unit: data.rate,
        total: (Math.round(data.hours * 100) * data.rate) / 100,
      },
    ];
    lines[0].total = Math.round(lines[0].total);
    for (const item of data.parts) {
      const p = await getPart(item.part);
      lines.push({
        label: p.name,
        qty: item.qty,
        unit: p.price,
        total: item.qty * p.price,
        part: p._id,
      });
    }
    const subtotal = lines.reduce((a, l) => a + l.total, 0);
    const net = subtotal - data.discount;
    const tax = Math.round((net * data.bps) / 10000);
    check(
      net > 0 && net + tax <= 99999999,
      "Total must be between $0.01 and $999,999.99.",
    );
    const version = (latest?.version || 0) + 1;
    await Estimate.create({
      ...base,
      lines,
      version,
      subtotal,
      bps: data.bps,
      discount: data.discount,
      tax,
      total: net + tax,
    });
    next = "Awaiting customer approval";
    message = "Estimate v" + version + " ready for review";
  }
  if (action === "decide") {
    requireStage("Awaiting customer approval");
    check(
      latest?.id === data.estimate && latest.status === "Pending",
      "Only the current estimate can be decided.",
    );
    latest.status = data.approve ? "Approved" : "Rejected";
    latest.decidedAt = new Date();
    await latest.save();
    next = data.approve ? "Estimate approved" : "Estimate rejected";
  }
  if (action === "advance") {
    requireStage(data.stage);
    next = {
      "Checked in": "Awaiting diagnosis",
      "Estimate approved": "Repair in progress",
      "Repair in progress": "Quality inspection",
      "Quality inspection": "Ready for pickup",
      "Estimate rejected": "Ready for pickup",
    }[stage];
    check(next, "No transition available.");
    if (stage === "Estimate rejected")
      check(user.role === "admin", "Only administrators can arrange a return.");
    if (stage === "Estimate approved") {
      check(latest?.status === "Approved", "Approval required.");
      for (const line of latest.lines.filter((l) => l.part)) {
        const p = await getPart(line.part);
        check(p.quantity >= line.qty, "Insufficient stock for " + p.name);
        p.quantity -= line.qty;
        await p.save();
        await Movement.create({
          workshop,
          actor: user._id,
          repair: job._id,
          part: p._id,
          unitCost:p.cost,delta: -line.qty,
          reason: "Repair · " + car.plate,
        });
      }
    }
  }
  if (action === "draft") {
    requireStage("Ready for pickup");
    check(
      !bill && latest?.status === "Approved" && data.due >= now.today,
      "An approved estimate and valid due date are required.",
    );
    const { lines, subtotal, discount, bps, tax, total, version } =
      latest.toObject();
    const account = requireRecord(
      await User.findOne({ workshop, _id: customer }),
    );
    await Invoice.create({
      ...base,
      lines,
      subtotal,
      discount,
      bps,
      tax,
      total,
      version,
      estimate: latest._id,
      number: "AF-" + job.id.toUpperCase(),
      vehicle: car.make + " " + car.model + " " + car.plate,
      billedTo: account.name,
      due: data.due,
      sent: false,
    });
    return;
  }
  if (action === "send") {
    check(bill && !bill.sent, "No draft available.");
    bill.sent = true;
    await bill.save();
    message = "Invoice issued";
  }
  if (action === "pickup") {
    requireStage("Ready for pickup");
    check(
      latest?.status === "Rejected" || (bill?.sent && bill.paid === bill.total),
      "Settle the invoice before pickup.",
    );
    job.pickup = { name: data.name, actor: user._id, at: new Date() };
    job.status = next = "Completed";
    car.status = "Off site";
    await car.save();
    if (job.appointment)
      requireRecord(
        await Appointment.findOneAndUpdate(
          { workshop, customer, _id: job.appointment },
          { $set: { status: "Completed" } },
        ),
      );
  }
  job.stage = next;
  if (next !== stage)
    job.history.push({ stage: next, at: new Date(), actor: user._id });
  await job.save();
  await notify(
    workshop,
    action === "send" ? [customer] : [customer, technician],
    car.plate + " · " + (message || next),
    "/repairs/" + job.id,
    true,
  );
}
