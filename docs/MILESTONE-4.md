# AutoFlow local pilot

Use the existing development database and start both terminals as described in the README. No deployment or hosted resource is required.

## Walkthrough

1. Sign in as owner. Open Settings and change daily hours, capacity, brand accent, labor USD per hour, percentage tax, invoice terms in days and PDF footer. The accent appears above dashboard highlights. Changes to billing defaults apply to new estimates and drafts. Employee access remains under People & access. Settings shows up to 50 recent workshop writes.
2. Use the header search for at least two characters of a plate, VIN, model, issue, stage or invoice number. Administrators can also search customer contact details. Open the matching vehicle or repair. Technician search is assignment-scoped. Customers see their own vehicles, repairs and sent invoices.
3. Follow the repair workflow in MILESTONE-3.md. Managers can check pending Stripe sessions. Expired sessions are released. If Stripe shows payment but the signed event is missing, replay it from Stripe. Only verified webhooks credit Stripe funds.
4. In Reports choose an inclusive date range of at most 366 days. Export CSV includes all categories, including those outside chart limits. Cash is recorded on receipt. Completed repairs use pickup date or legacy update time. Service and customer counts use non-cancelled, non-rejected appointments. Workload counts orders created in the period by current assignee. Outstanding amounts use current balances on sent invoices created in range. Inventory is a current snapshot. Parts margin excludes discounts and tax and uses cost at consumption when available. Earlier movements use current unit cost and trigger a disclosure. Do not expect revenue on a fresh seed with no payments.
5. In My account toggle in-app updates. This affects new notifications only. Use Verify email or the links on the sign-in page. Create a workshop registers an owner in a new tenant using the browser time zone.
6. With no SMTP_URL in development, open the newest text file in the ignored .local/mail directory. Copy its one-use URL into the browser, then submit the verification or password form. Links expire in 30 minutes. Treat files as credentials. Password reset revokes previous sessions. Production requires SMTP_URL and MAIL_FROM and verifies accounts at login. Use the resend link for existing accounts.

## Checks

Run npm test, npm run build, then npm run e2e. The Playwright suite uses an isolated temporary replica set, random credentials, and port 4199. Windows uses installed Edge. On Linux install Chromium with npx playwright install --with-deps chromium. Browser captures are in test-results. The GitHub workflow runs validation on push or pull request with read-only repository access and has no deployment step.

## Backup and recovery

Set BACKUP_KEY to a separate random secret of at least 32 characters. Keep a copy outside the repository and separate from archives. Choose BACKUP_DIR as an absolute directory or use .local/backups. Set BACKUP_INTERVAL_HOURS between 1 and 500 on one running API instance to take encrypted snapshots at startup and on the interval. Blank disables scheduled snapshots. The application must be running. Manage retention and offsite copies separately.

Run `npm run backup -w server` for a manual snapshot. Run `npm run restore -w server -- 123456789.afb autoflow_restore_drill` with an actual filename to restore into a new database on the configured MongoDB cluster. The target must be empty and named autoflow_restore_* with lowercase letters, digits or underscores. Restore verifies authentication and document counts. Recreate indexes with db:indexes against the restored database before using it. Backups use an in-memory transaction snapshot of application collections excluding temporary tokens and rate buckets. Designed for pilot-sized databases.

## Operations

GET /api/health checks MongoDB connectivity. API errors carry a request ID. Server errors go to stderr. Workshop writes record action, status, actor and request ID without request bodies. MongoDB-backed rate counters share fixed windows across instances. Production mode serves client/dist, requires HTTPS CLIENT_ORIGIN and secure cookies, and needs the index script before startup. Review production secrets, proxy trust, SMTP delivery, offsite backups, logging alerts and Stripe delivery separately before launch. No live payment processing is enabled.
