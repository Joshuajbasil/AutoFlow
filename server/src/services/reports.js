import { Invoice, Payment, Part, Movement } from "../models/business.js";
import { RepairOrder, Appointment } from "../models/operations.js";
import { User } from "../models/index.js";
import { clock, check } from "./intake.js";
import { parse } from "./workflow.js";
import { z } from "zod";
const day = 86400000;
function group(rows, key, val = () => 1) {
  const totals = new Map();
  for (const row of rows) {
    const name = key(row);
    totals.set(name, (totals.get(name) || 0) + val(row));
  }
  return [...totals]
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);
}
export async function report(shop, query) {
  const { today } = clock(shop.timezone),
    workshop = shop._id;
  const { start, end } = parse(
    z.strictObject({
      start: z.iso
        .date()
        .default(
          new Date(Date.parse(today) - 29 * day).toISOString().slice(0, 10),
        ),
      end: z.iso.date().default(today),
    }),
    query,
  );
  const days = (Date.parse(end) - Date.parse(start)) / day;
  check(days >= 0 && days <= 365, "Choose 1–366 days in chronological order.");
  const date = (d) =>
    d.toLocaleDateString("sv-SE", { timeZone: shop.timezone });
  const range = {
    $gte: new Date(Date.parse(start) - day),
    $lt: new Date(Date.parse(end) + 2 * day),
  };
  const within = (d) => date(d) >= start && date(d) <= end;
  const [cash, visits, jobs, invoices, parts, moves, people] =
    await Promise.all([
      Payment.find({ workshop, createdAt: range })
        .select("amount createdAt")
        .lean(),
      Appointment.find({
        workshop,
        day: { $gte: start, $lte: end },
        status: { $nin: ["Rejected", "Cancelled"] },
      })
        .select("day service customer")
        .lean(),
      RepairOrder.find({
        workshop,
        $or: [
          { createdAt: range },
          { "pickup.at": range },
          { status: "Completed", updatedAt: range },
        ],
      })
        .select("createdAt updatedAt status pickup technician")
        .lean(),
      Invoice.find({ workshop, sent: true, createdAt: range })
        .select("paid total lines createdAt number repair")
        .lean(),
      Part.find({ workshop }).select("category name cost quantity").lean(),
      Movement.find({ workshop, repair: { $exists: true } })
        .select("repair part unitCost")
        .lean(),
      User.find({ workshop }).select("name").lean(),
    ]);
  const names = new Map(people.map((u) => [String(u._id), u.name]));
  const buckets = new Map(
    Array.from({ length: days + 1 }, (_, i) => {
      const name = new Date(Date.parse(start) + i * day)
        .toISOString()
        .slice(0, 10);
      return [name, { name, revenue: 0, completed: 0, appointments: 0 }];
    }),
  );
  for (const p of cash)
    if (within(p.createdAt)) buckets.get(date(p.createdAt)).revenue += p.amount;
  for (const v of visits) buckets.get(v.day).appointments++;
  for (const j of jobs)
    if (j.status === "Completed") {
      const d = j.pickup?.at || j.updatedAt;
      if (within(d)) buckets.get(date(d)).completed++;
    }
  const daily = [...buckets.values()];
  const sent = invoices.filter((b) => within(b.createdAt));
  const outstanding = sent
    .filter((b) => b.total > b.paid)
    .map((b) => ({
      name: b.number,
      value: b.total - b.paid,
      repair: b.repair,
    }));
  const costs = new Map(
    moves.map((m) => [m.repair + ":" + m.part, m.unitCost]),
  );
  const current = new Map(parts.map((p) => [String(p._id), p.cost]));
  let estimated = false;
  const profit = sent.flatMap((b) =>
    b.lines
      .filter((l) => l.part)
      .map((l) => {
        const cost = costs.get(b.repair + ":" + l.part);
        if (cost == null) estimated = true;
        return {
          name: l.label,
          value: l.total - l.qty * (cost ?? current.get(String(l.part)) ?? 0),
        };
      }),
  );
  return {
    start,
    end,
    daily,
    estimated,
    outstanding,
    services: group(visits, (v) => v.service),
    workload: group(
      jobs.filter((j) => within(j.createdAt)),
      (j) => names.get(String(j.technician)) || "Unknown",
    ),
    customers: group(visits, (v) => names.get(String(v.customer)) || "Unknown"),
    inventory: group(
      parts,
      (p) => p.category,
      (p) => p.cost * p.quantity,
    ),
    profit: group(
      profit,
      (p) => p.name,
      (p) => p.value,
    ),
  };
}
