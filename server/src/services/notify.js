import { Notification } from "../models/business.js";
import { User } from "../models/index.js";
export async function notify(workshop, ids, message, path, admins = false) {
  const recipients = new Set(ids.filter(Boolean).map(String));
  if (admins)
    for (const u of await User.find({ workshop, active: true, role: "admin" }))
      recipients.add(u.id);
  for (const recipient of await User.distinct("_id",{workshop,_id:{$in:[...recipients]},alerts:{$ne:false},active:true}))
    await Notification.create({ workshop, recipient, message, path });
}
