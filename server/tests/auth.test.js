import { beforeAll, afterAll, beforeEach, describe, it, expect } from "vitest";
import request from "supertest";
import mongoose from "mongoose";
import jwt from "jsonwebtoken";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { binary } from "../src/config/devBinary.js";
import { snapshot, restore } from "../src/services/backup.js";
import Stripe from "stripe";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import { operations } from "../src/models/operations.js";
import { clock } from "../src/services/intake.js";
import { createApp } from "../src/app.js";
import { Workshop, User, CustomerProfile } from "../src/models/index.js";
import { cookieOptions } from "../src/middleware/auth.js";
import { loadConfig } from "../src/config/env.js";

let mongo, app, first, second, admin, tech, customer, outsider, hash;
const password = "Workshop-test-password-42";
const config = {
  JWT_SECRET: randomBytes(48).toString("hex"),
  CLIENT_ORIGIN: "http://localhost:5173",
  NODE_ENV: "test",
  TRUST_PROXY: "0",
};
const session = (user) =>
  `autoflow_session=${jwt.sign({ workshopId: user.workshop.toString(), version: user.tokenVersion || 0 }, config.JWT_SECRET, { subject: user.id, expiresIn: "8h", issuer: "autoflow", audience: "autoflow-web" })}`;
const mutate = (method, path, user) => {
  let req = request(app)
    [method](path)
    .set("X-AutoFlow-Client", "web")
    .set("Origin", config.CLIENT_ORIGIN);
  if (user) req = req.set("Cookie", session(user));
  return req;
};
beforeAll(async () => {
  mongo = await MongoMemoryReplSet.create({
    binary,
  });
  await mongoose.connect(mongo.getUri());
  await Promise.all([
    Workshop.init(),
    User.init(),
    CustomerProfile.init(),
    ...operations.map((m) => m.init()),
  ]);
  hash = await bcrypt.hash(password, 12);
});
beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Workshop.deleteMany({}),
    CustomerProfile.deleteMany({}),
    ...operations.map((m) => m.deleteMany({})),
  ]);
  [first, second] = await Workshop.create([
    { name: "Precision Auto", slug: "precision" },
    { name: "Other Shop", slug: "other-shop" },
  ]);
  [admin, tech, customer, outsider] = await User.create([
    {
      workshop: first.id,
      name: "Owner",
      email: "owner@test.dev",
      role: "admin",
      passwordHash: hash,
    },
    {
      workshop: first.id,
      name: "Tech",
      email: "tech@test.dev",
      role: "technician",
      passwordHash: hash,
    },
    {
      workshop: first.id,
      name: "Customer",
      email: "customer@test.dev",
      role: "customer",
      passwordHash: hash,
    },
    {
      workshop: second.id,
      name: "Outsider",
      email: "outsider@test.dev",
      role: "customer",
      passwordHash: hash,
    },
  ]);
  app = createApp(config);
});
afterAll(async () => {
  await mongoose.disconnect();
  if (mongo) await mongo.stop();
});

describe("authentication and input validation", () => {
  it("reports database health and requires authentication", async () => {
    expect((await request(app).get("/api/health")).status).toBe(200);
    expect((await request(app).get("/api/dashboard")).status).toBe(401);
  });
  it("creates a customer, hashes the password and persists a CRM profile", async () => {
    const response = await mutate("post", "/api/auth/register").send({
      name: "New Customer",
      email: "new@test.dev",
      password,
      workshopSlug: "precision",
    });
    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe("customer");
    expect(response.body.user.passwordHash).toBeUndefined();
    const user = await User.findById(response.body.user.id).select(
      "+passwordHash",
    );
    expect(user.passwordHash).not.toBe(password);
    expect(await bcrypt.compare(password, user.passwordHash)).toBe(true);
    const cookie = response.headers["set-cookie"];
    expect(cookie[0]).toContain("HttpOnly");
    expect(cookie[0]).toContain("SameSite=Lax");
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", cookie)).status,
    ).toBe(200);
    expect(
      await CustomerProfile.countDocuments({
        user: user.id,
        workshop: first.id,
      }),
    ).toBe(1);
  });
  it("rejects role escalation, query operators and short passwords", async () => {
    const input = {
      name: "New Customer",
      email: "new@test.dev",
      password,
      workshopSlug: "precision",
    };
    expect(
      (
        await mutate("post", "/api/auth/register").send({
          ...input,
          role: "admin",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await mutate("post", "/api/auth/register").send({
          ...input,
          password: "short",
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await mutate("post", "/api/auth/login").send({
          workshopSlug: "precision",
          email: { $ne: null },
          password,
        })
      ).status,
    ).toBe(400);
  });
  it("respects disabled customer registration", async () => {
    await Workshop.updateOne({ _id: first.id }, { registrationEnabled: false });
    expect(
      (
        await mutate("post", "/api/auth/register").send({
          name: "New Customer",
          email: "new@test.dev",
          password,
          workshopSlug: "precision",
        })
      ).status,
    ).toBe(400);
  });
  it("logs in with correct credentials only and never exposes password hashes", async () => {
    const valid = await mutate("post", "/api/auth/login").send({
      email: admin.email,
      password,
      workshopSlug: "precision",
    });
    expect(valid.status).toBe(200);
    expect(valid.body.user.passwordHash).toBeUndefined();
    expect(
      (
        await mutate("post", "/api/auth/login").send({
          email: admin.email,
          password: "incorrect",
          workshopSlug: "precision",
        })
      ).status,
    ).toBe(401);
    expect(
      (
        await mutate("post", "/api/auth/login").send({
          email: admin.email,
          password,
          workshopSlug: "other-shop",
        })
      ).status,
    ).toBe(401);
  });
  it("rejects duplicate email within a tenant but permits it in another", async () => {
    const input = {
      name: "Another Customer",
      email: customer.email,
      password,
      workshopSlug: "precision",
    };
    expect(
      (await mutate("post", "/api/auth/register").send(input)).status,
    ).toBe(409);
    expect(
      (
        await mutate("post", "/api/auth/register").send({
          ...input,
          workshopSlug: "other-shop",
        })
      ).status,
    ).toBe(201);
  });
  it("revokes a copied JWT on logout", async () => {
    const cookie = session(customer);
    expect(
      (await mutate("post", "/api/auth/logout", customer).send({})).status,
    ).toBe(204);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", cookie)).status,
    ).toBe(401);
  });
  it("changes password and revokes previous sessions", async () => {
    const oldCookie = session(customer);
    const next = "A-new-secure-password-123";
    const response = await mutate("post", "/api/auth/password", customer).send({
      currentPassword: password,
      newPassword: next,
    });
    expect(response.status).toBe(200);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", oldCookie)).status,
    ).toBe(401);
    expect(
      (
        await request(app)
          .get("/api/auth/me")
          .set("Cookie", response.headers["set-cookie"])
      ).status,
    ).toBe(200);
    const login = await mutate("post", "/api/auth/login").send({
      email: customer.email,
      password: next,
      workshopSlug: "precision",
    });
    expect(login.status).toBe(200);
  });
  it("limits sensitive requests", async () => {
    for (let i = 0; i < 20; i++)
      await mutate("post", "/api/auth/login").send({});
    expect((await mutate("post", "/api/auth/login").send({})).status).toBe(429);
  });
});

describe("roles, tenant boundaries and CSRF", () => {
  it("restricts directory access to admins and scopes pagination to the workshop", async () => {
    for (const user of [tech, customer])
      expect(
        (await request(app).get("/api/users").set("Cookie", session(user)))
          .status,
      ).toBe(403);
    const response = await request(app)
      .get("/api/users?limit=2&page=1")
      .set("Cookie", session(admin));
    expect(response.status).toBe(200);
    expect(response.body.users).toHaveLength(2);
    expect(response.body.pagination.total).toBe(3);
    expect(response.body.users.every((u) => u.workshopId === first.id)).toBe(
      true,
    );
    expect(JSON.stringify(response.body)).not.toContain("passwordHash");
  });
  it("creates technicians only through authorized administrators", async () => {
    const input = { name: "New Tech", email: "newtech@test.dev", password };
    expect((await mutate("post", "/api/users", tech).send(input)).status).toBe(
      403,
    );
    const response = await mutate("post", "/api/users", admin).send(input);
    expect(response.status).toBe(201);
    expect(response.body.user.role).toBe("technician");
    expect(response.body.user.workshopId).toBe(first.id);
  });
  it("blocks cross-tenant mutation and protects owner accounts", async () => {
    expect(
      (
        await mutate("patch", `/api/users/${outsider.id}/active`, admin).send({
          active: false,
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await mutate("patch", `/api/users/${admin.id}/active`, admin).send({
          active: false,
        })
      ).status,
    ).toBe(404);
    expect((await User.findById(outsider.id)).active).toBe(true);
  });
  it("deactivation revokes sessions; reactivation does not revive old sessions", async () => {
    const cookie = session(tech);
    expect(
      (
        await mutate("patch", `/api/users/${tech.id}/active`, admin).send({
          active: false,
        })
      ).status,
    ).toBe(200);
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", cookie)).status,
    ).toBe(401);
    expect(
      (
        await mutate("post", "/api/auth/login").send({
          email: tech.email,
          password,
          workshopSlug: "precision",
        })
      ).status,
    ).toBe(401);
    await mutate("patch", `/api/users/${tech.id}/active`, admin).send({
      active: true,
    });
    expect(
      (await request(app).get("/api/auth/me").set("Cookie", cookie)).status,
    ).toBe(401);
  });
  it("returns only personal data to customers and technicians on the dashboard", async () => {
    const owner = await request(app)
      .get("/api/dashboard")
      .set("Cookie", session(admin));
    expect(owner.body.summary).toEqual({
      customers: 1,
      technicians: 1,
      activeAccounts: 3,
      inactiveAccounts: 0,
    });
    for (const user of [customer, tech]) {
      const response = await request(app)
        .get("/api/dashboard")
        .set("Cookie", session(user));
      expect(response.body.summary).toBeNull();
      expect(response.body.recentAccounts).toEqual([]);
      expect(response.body.account.id).toBe(user.id);
    }
  });
  it("rejects missing CSRF header and untrusted origins", async () => {
    expect(
      (
        await request(app)
          .post("/api/auth/logout")
          .set("Cookie", session(admin))
          .send({})
      ).status,
    ).toBe(403);
    expect(
      (
        await mutate("post", "/api/auth/logout", admin)
          .set("Origin", "https://attacker.test")
          .send({})
      ).status,
    ).toBe(403);
  });
  it("allows profile updates but rejects mass assignment", async () => {
    expect(
      (
        await mutate("patch", "/api/auth/profile", customer).send({
          name: "Changed Name",
          phone: "555-0101",
          workshop: second.id,
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await mutate("patch", "/api/auth/profile", customer).send({
          name: "Changed Name",
          phone: "555-0101",
        })
      ).status,
    ).toBe(200);
    expect((await User.findById(customer.id)).name).toBe("Changed Name");
  });
  it("validates pagination and treats regex metacharacters as literal search text", async () => {
    expect(
      (
        await request(app)
          .get("/api/users?limit=999")
          .set("Cookie", session(admin))
      ).status,
    ).toBe(400);
    const response = await request(app)
      .get("/api/users?search=.*")
      .set("Cookie", session(admin));
    expect(response.body.pagination.total).toBe(0);
  });
  it("enforces secure production configuration", () => {
    expect(cookieOptions({ NODE_ENV: "production" }).secure).toBe(true);
    expect(() =>
      loadConfig({
        MONGODB_URI: "mongodb://localhost/test",
        JWT_SECRET: "short",
      }),
    ).toThrow();
    expect(() =>
      loadConfig({
        ...config,
        NODE_ENV: "production",
        MONGODB_URI: "mongodb://localhost/test",
      }),
    ).toThrow(/HTTPS/);
  });
});

const car = {
  make: "Honda",
  model: "Civic",
  plate: "ABC123",
  vin: "1HGCM82633A004352",
  year: 2003,
  mileage: 56789,
};
const day = new Date(Date.now() + 172800000).toISOString().slice(0, 10);
const getOps = async (user) =>
  (await request(app).get("/api/operations").set("Cookie", session(user))).body;
const post = (path, user, input) =>
  mutate("post", "/api/" + path, user).send(input);
const patch = (path, user, input) =>
  mutate("patch", "/api/" + path, user).send(input);

it("protects records and enforces ownership, assignment and VIN uniqueness", async () => {
  const v = await post("vehicles", customer, { ...car, customer: outsider.id });
  expect(v.status).toBe(201);
  expect(v.body.customer).toBe(customer.id);
  expect((await post("vehicles", customer, car)).status).toBe(409);
  expect((await post("vehicles", outsider, car)).status).toBe(201);
  expect((await patch("vehicles/" + v.body._id, outsider, car)).status).toBe(
    404,
  );
  expect((await getOps(tech)).vehicles).toHaveLength(0);
  expect(
    (
      await post("appointments", outsider, {
        vehicle: v.body._id,
        day,
        hour: 10,
        service: "Inspection",
      })
    ).status,
  ).toBe(404);
  expect(
    (
      await post("repairs", admin, {
        vehicle: v.body._id,
        technician: outsider.id,
        issue: "Noise",
        due: day,
      })
    ).status,
  ).toBe(404);
  expect((await getOps(customer)).people).toEqual([]);
});
it("serializes requests and releases capacity after cancellation", async () => {
  await patch("operations/settings", admin, {
    opening: 9,
    closing: 16,
    capacity: 1,
  }).expect(200);
  const ids = [];
  for (const vin of [car.vin, "1HGCM82633A004353"])
    ids.push((await post("vehicles", customer, { ...car, vin })).body._id);
  const book = (vehicle, hour) =>
    post("appointments", customer, {
      vehicle,
      day,
      hour,
      service: "Inspection",
    });
  await book(ids[0], 8).expect(409);
  const results = await Promise.all(ids.map((v) => book(v, 10)));
  expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
  const path = "appointments/" + results.find((r) => r.status === 201).body._id;
  await patch(path, customer, { status: "Confirmed" }).expect(403);
  await patch(path, admin, { status: "Confirmed" }).expect(200);
  await patch(path + "/slot", admin, { day, hour: 11 }).expect(200);
  await book(ids[0], 10).expect(201);
  await patch(path, customer, { status: "Cancelled" }).expect(200);
  await book(ids[1], 11).expect(201);
});
it("creates a customer, checks in once and preserves history after completion", async () => {
  const c = await post("customers", admin, {
    name: "Dana Lee",
    email: "dana@test.dev",
    address: "Main St",
    password,
  }).expect(201);
  await patch("customers/" + c.body.id, admin, {
    name: "Dana Lee",
    phone: "5551234",
    address: "Elm St",
  }).expect(200);
  const vehicle = (
    await post("vehicles", admin, { ...car, customer: c.body.id })
  ).body._id;
  const a = await post("appointments", admin, {
    vehicle,
    day,
    hour: 11,
    service: "Oil",
  }).expect(201);
  const job = {
    vehicle,
    appointment: a.body._id,
    technician: tech.id,
    due: day,
    issue: "Oil",
  };
  await post("repairs", admin, job).expect(409);
  await patch("appointments/" + a.body._id, admin, {
    status: "Confirmed",
  }).expect(200);
  await operations[1].updateOne(
    { _id: a.body._id },
    { day: clock(first.timezone).today },
  );
  const r = await post("repairs", admin, job).expect(201);
  await post("repairs", admin, job).expect(409);
  expect((await getOps(tech)).repairs).toHaveLength(1);
  expect((await getOps(customer)).vehicles).toHaveLength(0);

  const path = "repairs/" + r.body._id;
  const read = async (who) =>
    request(app)
      .get("/api/" + path)
      .set("Cookie", session(who));
  const act = (action, who, input = {}) =>
    post(path + "/" + action, who, input);
  const buyer = await User.findById(c.body.id);
  await act("pickup", admin, { name: "Dana" }).expect(409);
  await act("note", tech, { text: "Internal" }).expect(204);
  expect((await read(buyer)).body.notes).toEqual([]);
  expect((await read(outsider)).status).toBe(404);
  await act("advance", tech, { stage: "Checked in" }).expect(204);
  await act("diagnose", tech, {
    findings: "Wear",
    recommendation: "Replace",
    hours: 1,
    parts: [],
  }).expect(204);
  await act("estimate", admin, {
    labor: "Replace",
    hours: 1,
    rate: 5000,
    discount: 0,
    bps: 0,
    parts: [],
  }).expect(204);
  const estimate = (await read(buyer)).body.estimates[0]._id;
  await act("decide", buyer, { estimate, approve: false }).expect(204);
  await act("advance", admin, { stage: "Estimate rejected" }).expect(204);
  await act("pickup", admin, { name: "Dana" }).expect(204);

  const data = await getOps(admin);
  expect(data.appointments[0].status).toBe("Completed");
  expect(data.vehicles[0].status).toBe("Off site");
  expect(data.profiles[0].address).toBe("Elm St");
  await post("repairs", admin, {
    vehicle,
    technician: tech.id,
    due: day,
    issue: "Walk in",
  }).expect(201);
});

it("revises estimates, takes stock once, verifies payments and gates pickup", async () => {
  const vehicle = (await post("vehicles", customer, car)).body._id;
  const job = (
    await post("repairs", admin, {
      vehicle,
      technician: tech.id,
      due: day,
      issue: "Noise",
    })
  ).body;
  const path = "repairs/" + job._id;
  const read = async (who) =>
    (
      await request(app)
        .get("/api/" + path)
        .set("Cookie", session(who))
        .expect(200)
    ).body;
  const act = (action, who, input = {}) =>
    post(path + "/" + action, who, input);
  const product = {
    sku: "A123",
    name: "Filter",
    supplier: "West",
    category: "Filters",
    cost: 500,
    price: 1500,
    quantity: 1,
    low: 1,
  };
  const part = (await post("parts", admin, product).expect(200)).body._id;
  await post("parts", admin, product).expect(409);
  await post("parts", tech, product).expect(403);
  const parts = [{ part, qty: 2 }];
  await act("advance", tech, { stage: "Checked in" }).expect(204);
  await act("diagnose", tech, {
    findings: "Worn",
    recommendation: "Replace",
    hours: 1.5,
    parts,
  }).expect(204);
  const terms = {
    hours: 1.5,
    rate: 10000,
    labor: "Service",
    parts,
    discount: 1000,
    bps: 500,
  };
  await act("estimate", admin, { ...terms, total: 1 }).expect(400);
  await act("estimate", admin, terms).expect(204);
  await act("estimate", admin, terms).expect(204);
  const [latest, old] = (await read(customer)).estimates;
  expect(latest.total).toBe(17850);
  await act("decide", customer, { estimate: old._id, approve: true }).expect(
    409,
  );
  await act("decide", admin, { estimate: latest._id, approve: true }).expect(
    403,
  );
  await act("decide", customer, { estimate: latest._id, approve: true }).expect(
    204,
  );
  const advance = (stage) => act("advance", tech, { stage });
  await advance("Estimate approved").expect(409);
  await post("parts/" + part + "/adjust", admin, {
    delta: 2,
    reason: "Delivery",
  }).expect(200);
  await advance("Estimate approved").expect(204);
  await advance("Estimate approved").expect(409);
  expect((await read(admin)).parts[0].quantity).toBe(1);
  await advance("Repair in progress").expect(204);
  await act("rework", tech, { text: "Repeat inspection" }).expect(204);
  await advance("Repair in progress").expect(204);
  expect((await read(admin)).parts[0].quantity).toBe(1);
  await advance("Quality inspection").expect(204);
  await act("draft", admin, { due: day }).expect(204);
  expect((await read(customer)).invoice).toBeNull();
  await act("send", admin).expect(204);
  const b = (await read(customer)).invoice;
  const url = "invoices/" + b._id;
  const cash = { method: "Cash", amount: 5000, key: crypto.randomUUID() };
  await post(url + "/payments", admin, cash).expect(204);
  await post(url + "/payments", admin, cash).expect(204);
  expect((await read(customer)).invoice.balance).toBe(12850);
  await act("pickup", admin, { name: "Taylor" }).expect(409);
  await request(app)
    .get("/api/" + url + "/pdf")
    .set("Cookie", session(outsider))
    .expect(404);
  await request(app)
    .get("/api/" + url + "/pdf")
    .set("Cookie", session(customer))
    .expect("Content-Type", /pdf/)
    .expect(200);
  const secret = "whsec_" + randomBytes(24).toString("hex");
  const key = "sk_test_" + randomBytes(24).toString("hex");
  const hooked = createApp({
    ...config,
    STRIPE_SECRET_KEY: key,
    STRIPE_WEBHOOK_SECRET: secret,
  });
  await mongoose
    .model("Invoice")
    .updateOne({ _id: b._id }, { pending: "cs_example" });
  function event(amount, valid = true) {
    const payload = JSON.stringify({
      id: "evt_test",
      livemode: false,
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_example",
          metadata: { workshop: first.id, invoice: b._id },
          payment_status: "paid",
          currency: "usd",
          amount_total: amount,
        },
      },
    });
    const signature = new Stripe(key).webhooks.generateTestHeaderString({
      payload,
      secret,
    });
    return request(hooked)
      .post("/api/stripe/webhook")
      .set("Content-Type", "application/json")
      .set("stripe-signature", valid ? signature : "invalid")
      .send(payload);
  }
  await event(12850, false).expect(400);
  await event(5).expect(409);
  await event(12850).expect(200);
  await event(12850).expect(200);
  expect((await read(customer)).payments).toHaveLength(2);
  await act("pickup", admin, { name: "Taylor" }).expect(204);
  expect((await read(customer)).job.status).toBe("Completed");
  const alerts = (
    await request(app)
      .get("/api/notifications")
      .set("Cookie", session(customer))
  ).body;
  const reports = await request(app)
    .get("/api/reports")
    .set("Cookie", session(admin))
    .expect(200);
  expect(reports.body.daily.at(-1)).toMatchObject({
    revenue: 17850,
    completed: 1,
  });
  expect(reports.body.profit[0].value).toBe(2000);
  expect(reports.body.outstanding).toEqual([]);
  expect(alerts.unread).toBeGreaterThan(0);
  await patch("notifications/" + alerts.rows[0]._id, outsider, {}).expect(404);
  await patch("notifications/" + alerts.rows[0]._id, customer, {}).expect(204);
});
it("isolates admin reports, settings, search and preferences", async () => {
  for (const route of ["reports", "audit"])
    await request(app)
      .get("/api/" + route)
      .set("Cookie", session(customer))
      .expect(403);
  const rows = await request(app)
    .get("/api/search?q=Outsider")
    .set("Cookie", session(admin))
    .expect(200);
  expect(rows.body).toEqual([]);
  await patch("operations/settings", admin, {
    opening: 9,
    closing: 15,
    capacity: 3,
    laborRate: 7890,
    taxBps: 800,
  }).expect(200);
  await patch("preferences", customer, { alerts: false }).expect(200);
  expect(
    (await request(app).get("/api/overview").set("Cookie", session(customer)))
      .body.alerts,
  ).toBe(false);
  expect(
    (await request(app).get("/api/overview").set("Cookie", session(admin))).body
      .settings.laborRate,
  ).toBe(7890);
});
it("creates and verifies an owner and revokes sessions on reset", async () => {
  const links = [];
  app = createApp({
    ...config,
    capture: (url) => links.push(url.split("#")[1]),
  });
  const account = { email: "pilot@test.dev", workshopSlug: "pilot" };
  await post("auth/onboard", null, {
    ...account,
    password,
    name: "Pilot Owner",
    workshopName: "Pilot",
    timezone: "America/New_York",
  }).expect(201);
  await post("auth/verify", null, { token: links[0] }).expect(200);
  const login = await post("auth/login", null, { ...account, password }).expect(
    200,
  );
  expect(login.body.user.verified).toBe(true);
  await post("auth/request-reset", null, account).expect(200);
  await new Promise((resolve, reject) => {
    let n = 0;
    function poll() {
      if (links[1]) resolve();
      else if (n++ > 100) reject(Error("No reset link"));
      else setTimeout(poll, 10);
    }
    poll();
  });
  const change = { token: links[1], password: password + "2" };
  await post("auth/reset", null, change).expect(200);
  await post("auth/reset", null, change).expect(400);
  await request(app)
    .get("/api/auth/me")
    .set("Cookie", login.headers["set-cookie"])
    .expect(401);
});
it("authenticates encrypted snapshots and restores into an empty database only", async () => {
  const key = randomBytes(32).toString("hex");
  const bytes = await snapshot(mongoose.connection, key);
  const db = mongoose.connection.getClient().db("autoflow_restore_test");
  await expect(restore(db, key + "x", bytes)).rejects.toThrow();
  await restore(db, key, bytes);
  expect((await db.collection("users").findOne({ _id: admin._id })).email).toBe(
    admin.email,
  );
  await expect(restore(db, key, bytes)).rejects.toThrow();
});
