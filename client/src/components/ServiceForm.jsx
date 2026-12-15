import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogActions,
  DialogTitle,
  Stack,
  TextField,
  Button,
  MenuItem,
  Alert,
  Typography,
} from "@mui/material";
import { api, errorMessage } from "../services/api";
export const money = (c) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    c / 100,
  );
const amounts = ["cost", "price", "rate", "discount", "bps", "amount"];
const numbers = ["quantity", "low", "delta", "hours"];
export default function ServiceForm({ action, close, done, parts = [] }) {
  const {
    title,
    path,
    fields = [],
    initial = {},
    payload = {},
    message,
    items,
  } = action;
  const [lines, set] = useState(items || []);
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function submit(e) {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget));
    for (const k in data) {
      if (amounts.includes(k)) data[k] = Math.round(Number(data[k]) * 100);
      if (numbers.includes(k)) data[k] = Number(data[k]);
    }
    if (items)
      data.parts = lines.map(({ part, qty }) => ({ part, qty: Number(qty) }));
    wait(true);
    try {
      const result = await api.post(path, { ...data, ...payload });
      if (result.data?.url) window.location.assign(result.data.url);
      else done();
    } catch (e) {
      fail(errorMessage(e));
      wait(false);
    }
  }
  return (
    <Dialog open fullWidth maxWidth="sm" onClose={() => !busy && close()}>
      <form onSubmit={submit}>
        <DialogTitle>{title}</DialogTitle>
        <DialogContent>
          <Stack pt={1} gap={2.2}>
            {message && <Typography>{message}</Typography>}
            {fields.map(([key, label, options]) => {
              const numeric = amounts.includes(key) || numbers.includes(key);
              return (
                <TextField
                  key={key}
                  label={label}
                  name={key}
                  required
                  select={!!options}
                  type={numeric ? "number" : key === "due" ? "date" : "text"}
                  multiline={["findings", "recommendation", "text"].includes(
                    key,
                  )}
                  defaultValue={
                    initial[key] != null
                      ? amounts.includes(key)
                        ? initial[key] / 100
                        : initial[key]
                      : ""
                  }
                  slotProps={{
                    inputLabel: { shrink: true },
                    htmlInput: {
                      min: numeric && key !== "delta" ? 0 : undefined,
                      step: amounts.includes(key) || key === "hours" ? 0.01 : 1,
                    },
                  }}
                >
                  {options?.map((v) => (
                    <MenuItem key={v} value={v}>
                      {v}
                    </MenuItem>
                  ))}
                </TextField>
              );
            })}
            {items && (
              <>
                {lines.map((l, i) => (
                  <Stack key={i} direction="row" gap={1}>
                    <TextField
                      required
                      label="Part"
                      select
                      value={l.part}
                      onChange={(e) =>
                        set(
                          lines.map((r, j) =>
                            i === j ? { ...r, part: e.target.value } : r,
                          ),
                        )
                      }
                    >
                      {parts.map((p) => (
                        <MenuItem key={p._id} value={p._id}>
                          {p.sku} · {p.name} · {money(p.price)} ({p.quantity}{" "}
                          left)
                        </MenuItem>
                      ))}
                    </TextField>
                    <TextField
                      sx={{ maxWidth: 90 }}
                      type="number"
                      label="Qty"
                      value={l.qty}
                      required
                      slotProps={{ htmlInput: { min: 1 } }}
                      onChange={(e) =>
                        set(
                          lines.map((r, j) =>
                            i === j ? { ...r, qty: e.target.value } : r,
                          ),
                        )
                      }
                    />
                    <Button
                      onClick={() => set(lines.filter((_, j) => i !== j))}
                    >
                      Remove
                    </Button>
                  </Stack>
                ))}
                {parts.length ? (
                  <Button onClick={() => set([...lines, { part: "", qty: 1 }])}>
                    + Add part
                  </Button>
                ) : (
                  <Typography>
                    No parts in stock catalog. An administrator can add them in
                    Inventory.
                  </Typography>
                )}
              </>
            )}
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button disabled={busy} onClick={close}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" disabled={busy}>
            {busy ? "Saving…" : fields.length ? "Save" : "Confirm"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
}
