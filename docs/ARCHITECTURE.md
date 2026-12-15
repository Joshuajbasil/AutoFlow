# AutoFlow architecture

## Delivery boundary

See [local pilot](MILESTONE-4.md) for Milestone 4. See [intake](MILESTONE-2.md) and [repair workflow](MILESTONE-3.md) for current contracts.

## System structure

React/Vite → Axios `/api` → Express routes → validation/authentication/authorization → controllers/services → Mongoose → MongoDB. Vite proxies `/api` locally. In production deploy the compiled client and proxy `/api` to Express on the same HTTPS origin; history fallback belongs to the frontend host. Production Express can serve client/dist directly.

JavaScript ES modules throughout. Configuration is validated before listening. User responses use explicit serializers to avoid leaking hashes or session versions. MongoDB is required; there is no mock or in-memory application fallback. Tests use a disposable real MongoDB process.

## Model plan

All records have timestamps. Every tenant-owned collection includes required, immutable `workshop`. References are always validated with both ID and authenticated tenant before writing. Customer requests also filter by the authenticated customer, and technician repair requests by assigned technician. MongoDB references alone do not enforce these rules.

| Entity | Relationships and principal fields | Indexes / constraints | Delivery |
| --- | --- | --- | --- |
| Workshop | name, slug, timezone, capacity, registrationEnabled | unique slug | M1 |
| User | workshop, name, email, phone, role, active, passwordHash, tokenVersion | unique (workshop,email); (workshop,role,active,createdAt) | M1 |
| CustomerProfile | workshop, user, address, email preferences | unique (workshop,user) | M1 |
| Vehicle | workshop, customer User, make/model/year, VIN, plate, mileage, status | unique partial (workshop,VIN); (workshop,customer) | M2 |
| Appointment | workshop, customer, vehicle, serviceType, day, hour, status | (workshop,day,hour,status); (workshop,customer,day) | M2 |
| RepairOrder | workshop, customer, vehicle, optional appointment, assigned technician, issue, status, estimated completion, version | (workshop,technician,status); (workshop,customer,createdAt) | M2–3 |
| DiagnosticReport | workshop, repair, author, findings, recommendations | (workshop,repair,createdAt) | M3 |
| RepairEstimate | workshop, repair, customer, version, immutable line/pricing snapshot, approval decision/time | unique (workshop,repair,version) | M3 |
| Invoice | workshop, repair, customer, estimate, number, currency, amounts in minor units, dueAt, status | unique (workshop,number); (workshop,customer,status) | M3 |
| Payment | workshop, invoice, customer, provider event/payment IDs, verified amount/currency, status | unique provider event/payment IDs | M3 |
| InventoryPart | workshop, name, SKU, category, quantity, reorder level, supplier, unit cost/sell price | unique (workshop,SKU); (workshop,quantity) | M3 |
| Notification | workshop, recipient User, type, resource reference, readAt | (workshop,recipient,readAt,createdAt) | M3 |

Customer identity is created atomically in User. The optional CRM extension is lazily upserted on authenticated profile reads and explicitly created by the seed. Onboarding creates the workshop and its initial administrator in one transaction.

## Security model

- Eight-hour signed HS256 JWT in HttpOnly, SameSite=Lax cookie; Secure in production. JWT includes subject, tenant, session version, issuer, audience and expiry. Browser storage never holds tokens.
- Every authenticated request reloads active User and checks session version. Logout revokes all sessions. Password changes revoke older sessions and issue a new cookie. Deactivation/reactivation increments session version. No refresh-token endpoint in M1; sign in again after expiry.
- Mutations require JSON and `X-AutoFlow-Client: web`; browser cross-origin requests require a successful CORS preflight. Any supplied Origin must exactly match CLIENT_ORIGIN. Deployment must keep client and API on the same site. CORS alone is not authentication.
- bcrypt cost 12; passwords 12–72 UTF-8 bytes. Strict Zod allowlists prevent role/tenant mass assignment and Mongo query-operator injection. Search is escaped; pagination is bounded.
- Auth mutations limited to 20/IP/15 minutes and API requests to 180/IP/minute. MongoDB shares counters across instances outside tests.
- Admin can list tenant accounts, create technicians, and enable/disable customers/technicians. Owner accounts cannot be disabled through this API. Non-admins cannot inspect other accounts.
- Verification links and reset tokens expire after 30 minutes. Production login requires verification.

## Future consistency requirements

Appointment writes acquire a workshop revision lock inside a MongoDB transaction. Fixed hourly slots use a workshop-local date and hour. See the intake guide for constraints.

Repair workflow: checked_in → awaiting_diagnosis → diagnosis_completed → awaiting_approval → in_progress → quality_inspection → ready_for_pickup → completed. Server-owned transition rules and optimistic version checks prevent skipping approval or losing concurrent updates. Pickup completion records the actor and timestamp.

Estimates and invoices use server-calculated integer minor-unit totals and immutable pricing snapshots. Customer approval records the exact estimate version. Parts allocation uses an inventory movement ledger with unique `(workshop,repair,part)` and atomic stock guards; editing a repair cannot deduct stock twice. Payment webhooks use verified raw-body Stripe signatures, unique event IDs, and reconciliation with stored invoice/checkout IDs and amounts. Browser payment success redirects never mark invoices paid. Money/inventory operations require MongoDB transactions and replica-set deployment.

## Page and API roadmap

| Milestone | Pages | API namespaces |
| --- | --- | --- |
| 1 | Sign in, customer registration, overview, people/access (admin), account settings | auth, users, dashboard, health |
| 2 | Customer profiles, vehicles/history, appointment day/week/month calendar, repair list/details | customers, vehicles, appointments, repairs |
| 3 | Diagnostics, approvals, pickup, inventory, invoices, notifications | diagnostics, estimates, payments, parts, notifications |
| 4 | Reporting and production readiness | reports |

Recharts is installed for later operational reporting. No invented revenue or activity series are displayed in the foundation dashboard.
