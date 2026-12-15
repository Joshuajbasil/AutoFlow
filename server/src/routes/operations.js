import { notify } from "../services/notify.js";
import { Router } from "express";
import {
  User,
  Workshop,
  CustomerProfile,
  publicUser,
} from "../models/index.js";
import { Vehicle, Appointment, RepairOrder } from "../models/operations.js";
import { authorize } from "../middleware/auth.js";
import { validate } from "../validators/auth.js";
import * as schema from "../validators/operations.js";
import { createAccount, ensureCustomerProfile } from "../services/accounts.js";
import {
  clock,
  requireRecord,
  write,
  check,
  reserve,
  assign,
  checkIn,
  reserved,
} from "../services/intake.js";
import { HttpError } from "../utils/errors.js";

export const ops = Router();
const admin = authorize("admin"),
  desk = authorize("admin", "customer");
ops.param("id", (req, res, next, value) =>
  schema.id.safeParse(value).success
    ? next()
    : next(new HttpError(404, "Invalid identifier.")),
);
function scope(req) {
  return {
    workshop: req.workshopId,
    ...(req.user.role === "customer" ? { customer: req.user._id } : {}),
  };
}
ops.get("/operations", validate(schema.page, "query"), async (req, res) => {
  const workshop = req.workshopId,
    role = req.user.role;
  const shop = requireRecord(await Workshop.findById(workshop));
  const tech = role === "technician";
  const filter = scope(req);
  const jobs = { ...filter, ...(tech ? { technician: req.user._id } : {}) };
  const cars = tech
    ? { ...filter, _id: { $in: await RepairOrder.distinct("vehicle", jobs) } }
    : filter;
  const size = 100;
  const read = (query) =>
    query
      .sort({ _id: -1 })
      .skip((req.validated.page - 1) * size)
      .limit(size)
      .lean();
  const [vehicles, appointments, repairs, people, profiles] = await Promise.all(
    [
      read(Vehicle.find(cars)),
      tech ? [] : read(Appointment.find(filter)),
      read(
        RepairOrder.find(jobs).populate({
          path: "technician",
          match: { workshop },
          select: "name",
        }),
      ),
      role === "admin"
        ? read(
            User.find({
              workshop,
              role: { $in: ["customer", "technician"] },
            }).select("name email phone active role"),
          )
        : [],
      role === "admin"
        ? read(CustomerProfile.find({ workshop }).select("user address"))
        : [],
    ],
  );
  res.json({
    vehicles,
    appointments,
    repairs: repairs.map((r) => ({
      ...r,
      stage: r.status === "Completed" ? "Completed" : r.stage || "Checked in",
    })),
    people,
    profiles,
    more: [vehicles, appointments, repairs, people, profiles].some(
      (a) => a.length === size,
    ),
    shop: {
      opening: shop.opening,
      closing: shop.closing,
      capacity: shop.capacity,
      timezone: shop.timezone,
      ...clock(shop.timezone),
    },
  });
});
function mutate(method, path, guard, shape, handler) {
  ops[method](path, guard, validate(shape), async (req, res) => {
    const result = await write(req.workshopId, (shop, now) =>
      handler(req, req.validated, shop, now),
    );
    res
      .status(method === "post" && !path.includes(":id") ? 201 : 200)
      .json(result);
  });
}
mutate(
  "patch",
  "/operations/settings",
  admin,
  schema.settings,
  async (req, input, shop, now) => {
    const slots = await Appointment.aggregate([
      {
        $match: {
          workshop: shop._id,
          day: { $gte: now.today },
          status: { $in: reserved },
        },
      },
      { $group: { _id: { day: "$day", hour: "$hour" }, count: { $sum: 1 } } },
    ]);
    check(
      slots.every(
        (s) =>
          s.count <= input.capacity &&
          s._id.hour >= input.opening &&
          s._id.hour < input.closing,
      ),
      "Existing bookings conflict with these settings.",
    );
    Object.assign(shop, input);
    await shop.save();
    return input;
  },
);
mutate(
  "post",
  "/customers",
  admin,
  schema.customer,
  async (req, { address, ...input }) => {
    const account = await createAccount({
      ...input,
      workshop: req.workshopId,
      role: "customer",
    });
    const profile = await ensureCustomerProfile(account);
    profile.address = address;
    await profile.save();
    return publicUser(account);
  },
);
mutate(
  "patch",
  "/customers/:id",
  admin,
  schema.contact,
  async (req, { address, ...input }) => {
    const account = requireRecord(
      await User.findOneAndUpdate(
        { _id: req.params.id, workshop: req.workshopId, role: "customer" },
        { $set: input },
        { returnDocument: "after", runValidators: true },
      ),
    );
    const profile = await ensureCustomerProfile(account);
    profile.address = address;
    await profile.save();
    return publicUser(account);
  },
);
async function saveCar(car) {
  check(
    !(await Vehicle.exists({
      workshop: car.workshop,
      vin: car.vin,
      _id: { $ne: car._id },
    })),
    "VIN already registered in this workshop.",
  );
  return car.save();
}
mutate(
  "post",
  "/vehicles",
  desk,
  schema.vehicle.extend({ customer: schema.id.optional() }),
  async (req, input) => {
    const customer =
      req.user.role === "customer" ? req.user._id : input.customer;
    if (!customer) throw new HttpError(400, "Choose a customer.");
    requireRecord(
      await User.findOne({
        _id: customer,
        role: "customer",
        active: true,
        workshop: req.workshopId,
      }),
    );
    return saveCar(
      new Vehicle({ ...input, customer, workshop: req.workshopId }),
    );
  },
);
mutate("patch", "/vehicles/:id", desk, schema.vehicle, async (req, input) => {
  const car = requireRecord(
    await Vehicle.findOne({ ...scope(req), _id: req.params.id }),
  );
  check(
    car.status === "Off site" || req.user.role === "admin",
    "Contact the shop to edit a checked-in vehicle.",
  );
  return saveCar(Object.assign(car, input));
});
mutate(
  "post",
  "/appointments",
  desk,
  schema.booking,
  async (req, input, shop, now) => {
    const car = requireRecord(
      await Vehicle.findOne({ ...scope(req), _id: input.vehicle }),
    );
    await reserve(shop, now, input);
    const booking = await Appointment.create({
      ...input,
      customer: car.customer,
      workshop: shop._id,
    });
    await notify(
      shop._id,
      [booking.customer],
      booking.service + " requested for " + booking.day,
      "/calendar",
      true,
    );
    return booking;
  },
);
async function pending(req) {
  const visit = requireRecord(
    await Appointment.findOne({ ...scope(req), _id: req.params.id }),
  );
  check(
    ["Requested", "Confirmed"].includes(visit.status),
    "This appointment is no longer editable.",
  );
  return visit;
}
mutate(
  "patch",
  "/appointments/:id",
  desk,
  schema.decision,
  async (req, { status }) => {
    if (req.user.role !== "admin" && status !== "Cancelled")
      throw new HttpError(403, "Only managers can decide requests.");
    const visit = await pending(req);
    check(
      status === "Cancelled" || visit.status === "Requested",
      "Request already decided.",
    );
    visit.status = status;
    await notify(
      req.workshopId,
      [visit.customer],
      visit.service + " · " + visit.day + " · " + status,
      "/calendar",
      true,
    );
    return visit.save();
  },
);
mutate(
  "patch",
  "/appointments/:id/slot",
  admin,
  schema.slot,
  async (req, input, shop, now) => {
    const visit = await pending(req);
    Object.assign(visit, input);
    await reserve(shop, now, visit);
    await notify(
      shop._id,
      [visit.customer],
      visit.service + " moved to " + visit.day + " at " + visit.hour + ":00",
      "/calendar",
      true,
    );
    return visit.save();
  },
);
mutate("post", "/repairs", admin, schema.repair, (req, input, shop, now) =>
  checkIn(shop._id, now, input),
);
mutate(
  "patch",
  "/repairs/:id",
  admin,
  schema.assignment,
  async (req, input, shop, now) => {
    await assign(shop._id, now, input);
    await notify(
      shop._id,
      [input.technician],
      "Job assigned · due " + input.due,
      "/repairs/" + req.params.id,
    );
    return requireRecord(
      await RepairOrder.findOneAndUpdate(
        { ...scope(req), _id: req.params.id, status: "Checked in" },
        { $set: input },
        { returnDocument: "after" },
      ),
    );
  },
);
