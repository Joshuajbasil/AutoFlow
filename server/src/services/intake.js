import {notify} from './notify.js'
import mongoose from "mongoose";
import { Workshop, User } from "../models/index.js";
import { Appointment, Vehicle, RepairOrder } from "../models/operations.js";
import { HttpError } from "../utils/errors.js";

mongoose.set("transactionAsyncLocalStorage", true);
export function clock(timeZone) {
  const now = new Date();
  return {
    today: now.toLocaleDateString("sv-SE", { timeZone }),
    hour: Number(
      now.toLocaleTimeString("en-GB", {
        timeZone,
        hour: "2-digit",
        hourCycle: "h23",
      }),
    ),
  };
}
export function requireRecord(record) {
  if (!record) throw new HttpError(404, "Record unavailable.");
  return record;
}
export function check(condition, message) {
  if (!condition) throw new HttpError(409, message);
}
// All intake writers take the same workshop write lock first. Mongo retries
// conflicting transactions with a fresh snapshot before counting reservations.
export function write(workshop, fn) {
  return mongoose.connection.transaction(async () => {
    const shop = requireRecord(
      await Workshop.findOneAndUpdate(
        { _id: workshop },
        { $inc: { revision: 1 } },
        { returnDocument: 'after' },
      ),
    );
    return fn(shop, clock(shop.timezone));
  });
}
export const reserved = ["Requested", "Confirmed", "In Progress", "Completed"];
export async function reserve(shop, now, { day, hour, vehicle, _id }) {
  check(
    day > now.today || (day === now.today && hour > now.hour),
    "Choose a future hour.",
  );
  check(
    hour >= shop.opening && hour < shop.closing,
    "Choose a time during opening hours.",
  );
  const filter = {
    workshop: shop._id,
    day,
    hour,
    status: { $in: reserved },
    ...(_id ? { _id: { $ne: _id } } : {}),
  };
  check(
    (await Appointment.countDocuments(filter)) < shop.capacity,
    "This hour is fully booked.",
  );
  check(
    !(await Appointment.exists({ ...filter, vehicle })),
    "This vehicle is already booked at that hour.",
  );
}
export async function assign(workshop, now, { technician, due }) {
  check(due >= now.today, "Completion date cannot be in the past.");
  requireRecord(
    await User.findOne({
      _id: technician,
      workshop,
      role: "technician",
      active: true,
    }),
  );
}
export async function checkIn(workshop, now, input) {
  await assign(workshop, now, input);
  const car = requireRecord(
    await Vehicle.findOne({ workshop, _id: input.vehicle }),
  );
  check(car.status === "Off site", "Vehicle already checked in.");
  if (input.appointment) {
    const visit = requireRecord(
      await Appointment.findOne({
        workshop,
        _id: input.appointment,
        vehicle: car._id,
        customer: car.customer,
      }),
    );
    check(
      visit.status === "Confirmed" && visit.day <= now.today,
      "Confirm the visit and wait until its scheduled date.",
    );
    visit.status = "In Progress";
    await visit.save();
  }
  car.status = "Checked in";
  await car.save();
  const job=await RepairOrder.create({ ...input, workshop, customer: car.customer })
 await notify(workshop,[job.technician],'New job · '+car.plate,'/repairs/'+job.id)
 await notify(workshop,[job.customer],car.plate+' checked in','/repairs/'+job.id)
 return job
}
