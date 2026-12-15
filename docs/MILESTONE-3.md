# Repair to pickup

Use a replica set. With the existing .env, run npm install, npm run db:dev, npm run seed and npm run dev as described in the README. The helper keeps MongoDB 7.0.24 for existing development files. Seed adds three sample SKUs only when missing. Historical completed orders remain closed.

1. In Repair orders open a checked-in job. Administrators and assigned technicians can begin diagnosis, enter findings, recommended work, decimal labor hours and parts, and save staff-only notes.
2. The administrator sends an itemized estimate. Enter prices in USD and tax in percent. Tax applies after the fixed discount. Each revision uses current part prices and replaces the pending offer. Only the owning customer can approve or reject the latest version. After rejection the administrator can revise it or arrange a no-charge return.
3. Start repair to deduct parts. Insufficient stock rolls back the operation. Use Inventory to add products, edit supplier, costs, prices and thresholds, or record signed quantity adjustments with a reason. Start inspection, return for rework if needed, then mark ready for pickup.
4. The administrator generates a draft from the approved version and sends it. The customer can open Invoices or the repair order to view, print or download the PDF. Record cash, check or bank transfers only after receipt. These can be partial. A past-due unpaid balance displays Overdue. The administrator confirms pickup with the collector's name after settlement or a rejected return. The order, vehicle and linked visit update together.
5. Notifications are in-app only. Open Notifications to follow updates or mark them read. Business pages refresh every 30 seconds while visible without an active form.

## Stripe test setup

Set STRIPE_SECRET_KEY to a test secret beginning sk_test_ in the root .env. In a separate terminal with Stripe CLI installed, run `stripe login`, then `stripe listen --events checkout.session.completed,checkout.session.expired --forward-to http://127.0.0.1:4000/api/stripe/webhook`. Put the listener's whsec_ secret in STRIPE_WEBHOOK_SECRET and restart the API. Keep both secrets server-side. Use the customer account to pay the remaining balance through hosted card checkout. Keep the listener running through completion or expiration. For deployed test environments register the same HTTPS endpoint and use its own signing secret.

An open Stripe session blocks manual collection to prevent double payment. A cancelled browser visit can resume the same session. If webhook delivery fails, replay the event through Stripe before recording another payment. A successful redirect never credits an invoice. No refunds, live credentials or direct card storage are supported.

## API additions

Use the auth and JSON headers in API.md except for Stripe's signed raw webhook. All paths below are under /api. Monetary fields are integer cents, bps is hundredths of a percent. Part selections are arrays of {part,qty}. All lists with page support use 30 records per page.

| Endpoint | Inputs and permissions |
|---|---|
| GET /repairs/:id | Assigned technician, owning customer or administrator. Notes restricted to staff and billing restricted to admin and owner. |
| POST /repairs/:id/advance | Staff submit current stage to prevent stale transitions |
| POST /repairs/:id/note or /rework | Staff submit text |
| POST /repairs/:id/diagnose | Staff submit findings, recommendation, hours, parts |
| POST /repairs/:id/estimate | Admin submits labor, hours, rate, parts, discount, bps |
| POST /repairs/:id/decide | Customer submits estimate ID and approve boolean |
| POST /repairs/:id/draft, /send, /pickup | Admin submits due date, empty object, or collector name respectively |
| GET /parts?page=1 | Admin catalog and paginated stock history |
| POST /parts, /parts/:id/edit, /parts/:id/adjust | Admin enters sku, name, category, supplier, cost, price, low and initial quantity. Edit omits quantity. Adjust takes delta and reason. |
| GET /invoices?page=1, /invoices/:id/pdf | Admin or owner. Append ?download=1 to save PDF. |
| POST /invoices/:id/payments | Admin submits amount, method and unique UUID key reused for retries |
| POST /invoices/:id/checkout | Customer submits empty object for Stripe test URL |
| POST /stripe/webhook | Raw body and Stripe-Signature |
| GET /notifications?page=1, PATCH /notifications/:id | Recipient only. PATCH with empty object marks read. |
