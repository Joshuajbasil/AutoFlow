import Stripe from "stripe";
import PDFDocument from "pdfkit";
import { Invoice, Payment } from "../models/business.js";
import { notify } from "./notify.js";
import { write, check, requireRecord } from "./intake.js";
import { HttpError } from "../utils/errors.js";
export const enabled = (c) =>
  Boolean(
    c.STRIPE_SECRET_KEY?.startsWith("sk_test_") &&
      c.STRIPE_WEBHOOK_SECRET?.startsWith("whsec_"),
  );
export function summary(b, today) {
  const balance = b.total - b.paid;
  const status = !b.sent
    ? "Draft"
    : !balance
      ? "Paid"
      : b.due < today
        ? "Overdue"
        : b.paid
          ? "Partially Paid"
          : "Sent";
  return { ...b.toObject(), balance, status };
}
export async function credit(b, amount, method, key, actor, event) {
  check(
    b.sent && amount > 0 && amount <= b.total - b.paid,
    "Payment exceeds outstanding balance or invoice is a draft.",
  );
  const { workshop, customer, repair } = b;
  await Payment.create({
    workshop,
    customer,
    repair,
    invoice: b._id,
    amount,
    method,
    key,
    actor,
    event,
  });
  b.paid += amount;
  b.pending = undefined;
  await b.save();
  await notify(
    workshop,
    [customer],
    b.number + " · $" + (amount / 100).toFixed(2) + " received",
    "/repairs/" + repair,
    true,
  );
}
export async function checkout(config, b) {
  if (!enabled(config))
    throw new HttpError(503, "Stripe test checkout is not configured.");
  check(b.sent && b.total > b.paid, "No outstanding balance.");
  const stripe = new Stripe(config.STRIPE_SECRET_KEY);
  if (b.pending) {
    const previous = await stripe.checkout.sessions.retrieve(b.pending);
    if (previous.status === "open") return previous.url;
    check(previous.status === "expired", "Waiting for Stripe confirmation.");
  }
  const url = config.CLIENT_ORIGIN + "/repairs/" + b.repair;
  const session = await stripe.checkout.sessions.create(
    {
      mode: "payment",
      payment_method_types: ["card"],
      success_url: url + "?checkout=returned",
      cancel_url: url,
      metadata: { invoice: b.id, workshop: String(b.workshop) },
      line_items: [
        {
          price_data: {
            currency: "usd",
            unit_amount: b.total - b.paid,
            product_data: { name: b.number },
          },
          quantity: 1,
        },
      ],
    },
    { idempotencyKey: b.id + "-" + b.paid + "-" + (b.pending || "first") },
  );
  b.pending = session.id;
  await b.save();
  return session.url;
}
export function webhook(config) {
  return async (req, res) => {
    if (!enabled(config)) throw new HttpError(503, "Stripe unavailable.");
    let event;
    try {
      event = new Stripe(config.STRIPE_SECRET_KEY).webhooks.constructEvent(
        req.body,
        req.get("stripe-signature"),
        config.STRIPE_WEBHOOK_SECRET,
      );
    } catch {
      throw new HttpError(400, "Invalid Stripe signature.");
    }
    const s = event.data.object;
    if (
      !event.livemode &&
      ["checkout.session.completed", "checkout.session.expired"].includes(
        event.type,
      ) &&
      s.metadata?.invoice
    ) {
      const { invoice, workshop } = s.metadata;
      await write(workshop, async () => {
        const key = "stripe:" + s.id;
        if (await Payment.exists({ workshop, key })) return;
        const b = requireRecord(
          await Invoice.findOne({ _id: invoice, workshop }),
        );
        if (event.type === "checkout.session.expired") {
          if (b.pending === s.id) {
            b.pending = undefined;
            await b.save();
          }
          return;
        }
        check(
          b.pending === s.id &&
            s.payment_status === "paid" &&
            s.currency === "usd" &&
            s.amount_total === b.total - b.paid,
          "Unmatched payment.",
        );
        await credit(b, s.amount_total, "Stripe", key, b.customer, event.id);
      });
    }
    res.sendStatus(200);
  };
}
export async function reconcile(config,workshop,id){
 if(!enabled(config))throw new HttpError(503,'Configure Stripe test credentials first.')
 const b=requireRecord(await Invoice.findOne({workshop,_id:id,sent:true}))
 if(!b.pending)return {message:'No open checkout.'}
 const s=await new Stripe(config.STRIPE_SECRET_KEY).checkout.sessions.retrieve(b.pending)
 check(!s.livemode&&s.metadata.invoice===b.id&&s.metadata.workshop===String(workshop)&&s.currency==='usd'&&s.amount_total===b.total-b.paid,'Checkout details do not match.')
 if(s.status==='expired')await Invoice.updateOne({workshop,_id:id,pending:s.id},{$unset:{pending:1}})
 return {message:s.status==='expired'?'Expired checkout released.':s.payment_status==='paid'?'Stripe shows paid. Replay the signed completion event to post this payment.':'Checkout still open.'}
}
export function pdf(res, b, shop, payments, download) {
  const doc = new PDFDocument({ margin: 50 });
  res
    .type("application/pdf")
    .set(
      "Content-Disposition",
      (download ? "attachment" : "inline") +
        '; filename="' +
        b.number +
        '.pdf"',
    );
  doc.pipe(res);
  const money = (n) => "$" + (n / 100).toFixed(2);
  doc.fontSize(20).fillColor("#154eb9").text(shop.name).moveDown();
  doc
    .fontSize(14)
    .fillColor("#142238")
    .text("INVOICE  " + b.number + "   /   " + b.status);
  doc
    .fontSize(11)
    .text(
      "Issued " + b.createdAt.toISOString().slice(0, 10) + "     Due " + b.due,
    )
    .text(b.billedTo + "   |   " + b.vehicle)
    .moveDown();
  for (const l of b.lines)
    doc
      .text(
        l.label +
          "    " +
          l.qty +
          " x " +
          money(l.unit) +
          "     " +
          money(l.total),
      )
      .moveDown(0.5);
  doc
    .moveDown()
    .text("Subtotal " + money(b.subtotal))
    .text("Discount " + money(b.discount))
    .text("Tax " + b.bps / 100 + "%   " + money(b.tax))
    .text("Total " + money(b.total))
    .text("Paid " + money(b.paid))
    .fontSize(16)
    .text("Balance " + money(b.balance));
  for (const p of payments)
    doc
      .fontSize(10)
      .text(
        p.createdAt.toISOString().slice(0, 10) +
          "   " +
          p.method +
          "   " +
          money(p.amount),
      );
  if(shop.footer)doc.moveDown().fontSize(10).text(shop.footer)
 doc.end();
}
