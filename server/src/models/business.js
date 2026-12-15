import mongoose from "mongoose";
const { Schema, model } = mongoose;
const ref = (ref) => ({ type: Schema.Types.ObjectId, ref, required: true });
const tenant = (fields) =>
  new Schema(
    { workshop: ref("Workshop"), ...fields },
    { timestamps: true, strict: "throw" },
  );
const job = { repair: ref("RepairOrder"), customer: ref("User") };
const amount = { type: Number, min: 0, required: true };
const part = tenant({
  sku: { type: String, required: true },
  name: String,
  category: String,
  supplier: String,
  cost: amount,
  price: amount,
  quantity: amount,
  low: amount,
});
part.index({ workshop: 1, sku: 1 }, { unique: true });
export const Part = model("InventoryPart", part);
const movement = tenant({
  part: ref("InventoryPart"),
  unitCost:Number,
  delta: Number,
  reason: String,
  actor: ref("User"),
  repair: { type: Schema.Types.ObjectId, ref: "RepairOrder" },
});
movement.index(
  { workshop: 1, repair: 1, part: 1 },
  { unique: true, partialFilterExpression: { repair: { $exists: true } } },
);
export const Movement = model("InventoryMovement", movement);
const report = tenant({
  ...job,
  author: ref("User"),
  findings: String,
  recommendation: String,
  hours: Number,
  parts: [{ part: ref("InventoryPart"), qty: Number, name: String }],
});
report.index({ workshop: 1, repair: 1 });
export const Report = model("DiagnosticReport", report);
const note = tenant({
  repair: ref("RepairOrder"),
  author: ref("User"),
  text: String,
});
export const Note = model("InternalNote", note);
const pricing = {
  ...job,
  lines: [
    {
      label: String,
      qty: Number,
      unit: amount,
      total: amount,
      part: Schema.Types.ObjectId,
    },
  ],
  subtotal: amount,
  discount: amount,
  tax: amount,
  bps: Number,
  total: amount,
  version: Number,
};
const quote = tenant({
  ...pricing,
  status: {
    type: String,
    enum: ["Pending", "Approved", "Rejected"],
    default: "Pending",
  },
  decidedAt: Date,
});
quote.index({ workshop: 1, repair: 1, version: 1 }, { unique: true });
export const Estimate = model("RepairEstimate", quote);
const bill = tenant({
  ...pricing,
  number: String,
  estimate: ref("RepairEstimate"),
  paid: { type: Number, default: 0 },
  sent: Boolean,
  due: String,
  vehicle: String,
  billedTo: String,
  pending: String,
});
bill.index({ workshop: 1, repair: 1 }, { unique: true });
bill.index({ workshop: 1, number: 1 }, { unique: true });
bill.index({workshop:1,sent:1,createdAt:1})
export const Invoice = model("Invoice", bill);
const payment = tenant({
  ...job,
  invoice: ref("Invoice"),
  amount,
  method: String,
  key: { type: String, unique: true },
  event: String,
  actor: ref("User"),
});
payment.index({workshop:1,createdAt:1})
export const Payment = model("Payment", payment);
const alert = tenant({
  recipient: ref("User"),
  message: String,
  path: String,
  readAt: Date,
});
alert.index({ workshop: 1, recipient: 1, createdAt: -1 });
export const Notification = model("Notification", alert);
export const business = [
  Part,
  Movement,
  Report,
  Note,
  Estimate,
  Invoice,
  Payment,
  Notification,
];
