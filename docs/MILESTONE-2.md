# Workshop intake

Start the database with `npm run db:dev`, then run `npm run seed` once and `npm run dev`. Use http://localhost:5173 with the README demo accounts. Keep the existing .env. Back up existing data before upgrading a standalone installation. Stop the old standalone process first. The helper uses the same persistent .local/mongodb directory and port 27017 with a single-node replica set. For external databases use a replica set or Atlas, and run `npm run db:indexes -w server` before serving production traffic.

1. Administrators use Customers to create an account with an initial password, edit contact details, and add a vehicle. Email remains the sign-in identifier. Customers can also register themselves and add vehicles.
2. In Appointments choose a day, select a vehicle and enter a service and start hour. Administrators set opening time, closing time and concurrent capacity under Hours & capacity. The defaults are daily 08:00–17:00 and four one-hour visits. Requests reserve capacity immediately. Rejection and cancellation free the slot. Rescheduling retains the previous decision. Dates and hours are workshop-local wall times. Repeated DST hours share one slot. Use daytime hours to avoid DST gaps.
3. Administrators can confirm, reject, reschedule or cancel. Check-in appears on confirmed visits on or after the scheduled date. For immediate service use Walk-in check-in. Select an active technician, describe the issue and set an estimated completion date.
4. Technicians see their assigned jobs and associated vehicles. Administrators can reassign jobs or change due dates. Use Open order for the [current repair and pickup workflow](MILESTONE-3.md).
5. Open a customer or vehicle to review linked records. Recent activity shows most recently changed records, not a permanent audit trail. Refresh or return focus to load edits by other users.

The seed adds three vehicles, three visits and one assigned job only when the demo workshop has no vehicles. Existing appointments retain their original dates. Use the calendar or All open appointments to locate older requests.

## REST API additions

All endpoints below use the /api prefix and the authentication and mutation headers in API.md. IDs are MongoDB ObjectId strings. Dates use YYYY-MM-DD and hours are integers from 0 to 23. A conflict returns 409. Unavailable records return 404.

| Method and path | Access | Payload or result |
|---|---|---|
| GET /operations?page=1 | All roles | shop, vehicles, appointments, repairs, people, profiles, more. Up to 100 per collection per page. The UI combines pages for local filtering. |
| PATCH /operations/settings | Admin | opening, closing, capacity |
| POST /customers | Admin | name, email, password, phone, address |
| PATCH /customers/:id | Admin | name, phone, address |
| POST /vehicles | Admin or owner | make, model, year, vin, plate, mileage, customer ID for admin |
| PATCH /vehicles/:id | Admin or owner | Same vehicle fields without customer. Customers may only edit off-site vehicles. |
| POST /appointments | Admin or owner | vehicle, service, day, hour |
| PATCH /appointments/:id | Admin or owner | status of Confirmed, Rejected or Cancelled. Customers can only cancel. |
| PATCH /appointments/:id/slot | Admin | day, hour |
| POST /repairs | Admin | vehicle, optional appointment, technician, issue, due |
| PATCH /repairs/:id | Admin | technician, due |


Intake transactions increment the workshop revision before capacity checks. Concurrent writers retry against a fresh snapshot. The vehicle VIN and active repair constraints also have unique database indexes. Walk-ins do not consume calendar reservations. This design targets small workshops. For large histories, replace the client-side combination of pages with date-range and search queries.
