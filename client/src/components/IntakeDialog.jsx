import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogActions,
  Button,
  TextField,
  MenuItem,
  Stack,
  Alert,
  Typography,
} from "@mui/material";
import { api, errorMessage } from "../services/api";
import { time } from "./Calendar";

export default function IntakeDialog({
  dialog,
  close,
  saved,
  shop,
  customers,
  team,
  cars,
  admin,
}) {
  const { kind, row = {}, title, path, method = "post", body } = dialog;
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const options = (items) =>
    items.filter((i) => i.active).map((i) => [i._id, i.name + " · " + i.email]);
  const hours = Array.from({ length: shop.closing - shop.opening }, (_, i) => [
    shop.opening + i,
    time(shop.opening + i),
  ]);
  const fields = {
    customer: [
      ["name", "Full name"],
      ...(!row._id
        ? [
            ["email", "Email", "email"],
            ["password", "Initial password (12–72 characters)", "password"],
          ]
        : []),
      ["phone", "Phone"],
      ["address", "Address"],
    ],
    vehicle: [
      ...(admin && !row._id ? [["customer", "Owner", options(customers)]] : []),
      ["make", "Make"],
      ["model", "Model"],
      ["year", "Year", "number"],
      ["vin", "VIN (17 characters)"],
      ["plate", "License plate"],
      ["mileage", "Mileage", "number"],
    ],
    settings: [
      ["opening", "Opening hour (0–23)", "number"],
      ["closing", "Closing hour (1–24)", "number"],
      ["capacity", "Bookings per hour (1–100)", "number"],
    ],
  };
  const car = [
    "vehicle",
    "Vehicle",
    cars.map((c) => [c._id, c.make + " " + c.model + " · " + c.plate]),
  ];
  const slot = [
    ["day", "Visit date", "date"],
    ["hour", "Start time", hours],
  ];
  const assignment = [
    ["technician", "Assigned technician", options(team)],
    ["due", "Estimated completion", "date"],
  ];
  fields.booking = [car, ["service", "Service type"], ...slot];
  fields.slot = slot;
  fields.job = [
    ...(!row.appointment
      ? [
          [
            "vehicle",
            "Vehicle",
            car[2].filter(
              ([id]) => cars.find((c) => c._id === id).status === "Off site",
            ),
          ],
        ]
      : []),
    ["issue", "Reported issue"],
    ...assignment,
  ];
  fields.assign = assignment;
  const inputs = fields[kind] || [];
  const missing = inputs.find(
    ([, , type]) => Array.isArray(type) && !type.length,
  );
  async function submit(e) {
    e.preventDefault();
    const input = Object.fromEntries(new FormData(e.currentTarget));
    for (const key of [
      "hour",
      "opening",
      "closing",
      "capacity",
      "year",
      "mileage",
    ])
      if (key in input) input[key] = Number(input[key]);
    if (row.appointment && kind === "job")
      Object.assign(input, {
        appointment: row.appointment,
        vehicle: row.vehicle,
      });
    setBusy(true);
    try {
      await api[method](path, body || input);
      saved(
        kind === "customer" && !row._id
          ? "Customer created. Share the initial password securely."
          : "Changes saved.",
      );
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open fullWidth maxWidth="xs" onClose={() => !busy && close()}>
      <form onSubmit={submit}>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Stack gap={2.5} pt={1}>
            {dialog.message && <Typography>{dialog.message}</Typography>}
            {missing && (
              <Alert severity="info">
                {
                  {
                    customer: "Add an active customer first.",
                    vehicle: "Register an available vehicle first.",
                    technician:
                      "Add an active technician in People & access first.",
                  }[missing[0]]
                }
              </Alert>
            )}
            {["booking", "slot", "settings", "job", "assign"].includes(
              kind,
            ) && (
              <Typography variant="body2">
                {shop.timezone} · Daily {time(shop.opening)} –{" "}
                {time(shop.closing)} · One-hour appointments
              </Typography>
            )}
            {inputs.map(([key, label, type]) => (
              <TextField
                key={key}
                name={key}
                label={label}
                required={!["phone", "address"].includes(key)}
                select={Array.isArray(type)}
                type={Array.isArray(type) ? undefined : type}
                multiline={key === "issue"}
                defaultValue={row[key]?._id ?? row[key] ?? ""}
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: {
                    min:
                      type === "date"
                        ? shop.today
                        : type === "number"
                          ? 0
                          : undefined,
                    minLength: key === "password" ? 12 : undefined,
                  },
                }}
              >
                {Array.isArray(type)
                  ? type.map(([value, text]) => (
                      <MenuItem key={value} value={value}>
                        {text}
                      </MenuItem>
                    ))
                  : undefined}
              </TextField>
            ))}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button
            variant="contained"
            type="submit"
            disabled={busy || !!missing}
          >
            {busy ? "Saving…" : body ? "Confirm" : "Save"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
