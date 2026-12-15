import { z } from "zod";
import { employeeSchema } from "./auth.js";
export const id = z.string().regex(/^[0-9a-f]{24}$/i);
const label = z.string().trim().min(1).max(80);
const day = z.iso.date();
export const settings = z
  .strictObject({
    name:label.optional(),accent:z.string().regex(/^#[a-f0-9]{6}$/i).optional(),
    laborRate:z.number().int().min(0).max(99999999).optional(),taxBps:z.number().int().min(0).max(10000).optional(),
    footer:z.string().trim().max(250).optional(),terms:z.number().int().min(0).max(365).optional(),registrationEnabled:z.boolean().optional(),
    opening: z.number().int().min(0).max(23),
    closing: z.number().int().min(1).max(24),
    capacity: z.number().int().min(1).max(100),
  })
  .refine((s) => s.opening < s.closing, "Closing must follow opening");
export const customer = employeeSchema.extend({
  address: z.string().trim().max(300),
});
export const contact = customer.omit({ password: true, email: true });
export const vehicle = z.strictObject({
  make: label,
  model: label,
  plate: label.toUpperCase(),
  vin: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-HJ-NPR-Z0-9]{17}$/,
      "Enter 17 VIN characters without I, O or Q",
    ),
  year: z
    .number()
    .int()
    .min(1886)
    .max(new Date().getFullYear() + 1),
  mileage: z.number().int().nonnegative().max(9999999),
});
export const slot = z.strictObject({
  day,
  hour: z.number().int().min(0).max(23),
});
export const booking = slot.extend({ service: label, vehicle: id });
export const assignment = z.strictObject({ technician: id, due: day });
export const repair = assignment.extend({
  vehicle: id,
  appointment: id.optional(),
  issue: z.string().trim().min(1).max(2000),
});
export const decision = z.strictObject({
  status: z.enum(["Confirmed", "Cancelled", "Rejected"]),
});
export const page = z.strictObject({
  page: z.coerce.number().int().positive().max(10000).default(1),
});
