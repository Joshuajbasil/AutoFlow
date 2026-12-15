import {business} from './business.js'
import {platform} from './platform.js'
import mongoose from "mongoose";
const { Schema, model } = mongoose;
const ref = (name, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
});
const record = (fields) =>
  new Schema(
    {
      workshop: { ...ref("Workshop"), immutable: true },
      customer: { ...ref("User"), immutable: true },
      ...fields,
    },
    { timestamps: true, strict: "throw" },
  );
const required = { type: String, required: true };
const vehicle = record({
  make: required,
  model: required,
  plate: required,
  vin: required,
  year: { type: Number, min: 1886, required: true },
  mileage: { type: Number, min: 0, required: true },
  status: {
    type: String,
    enum: ["Off site", "Checked in"],
    default: "Off site",
  },
});
vehicle.index({ workshop: 1, vin: 1 }, { unique: true });
vehicle.index({ workshop: 1, customer: 1 });
export const Vehicle = model("Vehicle", vehicle);
const appointment = record({
  vehicle: ref("Vehicle"),
  service: required,
  day: required,
  hour: { type: Number, required: true },
  status: {
    type: String,
    enum: [
      "Requested",
      "Confirmed",
      "Rejected",
      "Cancelled",
      "In Progress",
      "Completed",
    ],
    default: "Requested",
  },
});
appointment.index({ workshop: 1, day: 1, hour: 1, status: 1 });
appointment.index({ workshop: 1, customer: 1, day: 1 });
export const Appointment = model("Appointment", appointment);
const repair = record({
  vehicle: ref("Vehicle"),
  appointment: ref("Appointment", false),
  technician: ref("User"),
  issue: required,
  stage:{type:String,default:'Checked in'},
  history:[{stage:String,at:Date,actor:Schema.Types.ObjectId}],
  pickup:{name:String,at:Date,actor:Schema.Types.ObjectId},
  due: required,
  status: {
    type: String,
    enum: ["Checked in", "Completed"],
    default: "Checked in",
  },
});
repair.index({ workshop: 1, technician: 1, status: 1 });
repair.index(
  { workshop: 1, vehicle: 1 },
  { unique: true, partialFilterExpression: { status: "Checked in" } },
);
repair.index({workshop:1,customer:1,createdAt:-1})
repair.index({workshop:1,'pickup.at':1})
export const RepairOrder = model("RepairOrder", repair);
export const operations = [Vehicle, Appointment, RepairOrder,...business,...platform];
