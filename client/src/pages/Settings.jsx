import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Paper,
  Stack,
  TextField,
  Button,
  FormControlLabel,
  Checkbox,
  Alert,
  Typography,
} from "@mui/material";
import { useAuth } from "../context/AuthContext";
import { useApi } from "../hooks/useApi";
import { api, errorMessage } from "../services/api";
import { PageTitle, Loading, Failure } from "../components/Common";
export default function Settings() {
  const { restore } = useAuth();
  const { data, error, reload } = useApi("/overview"),
    audit = useApi("/audit");
  const [feedback, set] = useState(() => {
      if (sessionStorage.getItem("saved-shop"))
        return ["success", "Settings saved."];
      return null;
    }),
    [busy, wait] = useState(false);
  useEffect(() => {
    sessionStorage.removeItem("saved-shop");
  }, []);
  if (error) return <Failure message={error} retry={reload} />;
  if (!data) return <Loading />;
  const s = data.settings;
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    for (const k of ["opening", "closing", "capacity", "terms"])
      body[k] = Number(body[k]);
    for (const k of ["taxBps", "laborRate"])
      body[k] = Math.round(body[k] * 100);
    body.registrationEnabled = !!body.registrationEnabled;
    wait(true);
    try {
      await api.patch("/operations/settings", body);
      set(["success", "Settings saved."]);
      if (body.name !== s.name) {
        sessionStorage.setItem("saved-shop", "1");
        await restore();
      } else audit.reload();
    } catch (e) {
      set(["error", errorMessage(e)]);
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <PageTitle
        title="Workshop settings"
        eyebrow={s.slug}
        description={s.timezone}
        action={
          <Button component={Link} to="/people">
            Manage employees
          </Button>
        }
      />
      <Paper variant="outlined" sx={{ p: 3 }}>
        <Stack component="form" onSubmit={submit} gap={2.5}>
          {Object.entries({
            name: "Workshop name",
            accent: "Brand color",
            opening: "Opening hour (0–23)",
            closing: "Closing hour (1–24)",
            capacity: "Visits per hour",
            laborRate: "Hourly labor ($)",
            taxBps: "Tax (%)",
            terms: "Payment terms (days)",
            footer: "Invoice footer",
          }).map(([k, label]) => {
            const decimal = ["taxBps", "laborRate"].includes(k);
            return (
              <TextField
                key={k}
                name={k}
                label={label}
                required={k !== "footer"}
                type={
                  k === "accent"
                    ? "color"
                    : ["name", "footer"].includes(k)
                      ? "text"
                      : "number"
                }
                defaultValue={decimal ? s[k] / 100 : s[k]}
                slotProps={{
                  inputLabel: { shrink: true },
                  htmlInput: { step: decimal ? 0.01 : 1 },
                }}
              />
            );
          })}
          <FormControlLabel
            control={
              <Checkbox
                name="registrationEnabled"
                defaultChecked={s.registrationEnabled}
              />
            }
            label="Allow customer registration"
          />
          {feedback && <Alert severity={feedback[0]}>{feedback[1]}</Alert>}
          <Button variant="contained" disabled={busy} type="submit">
            Save settings
          </Button>
        </Stack>
      </Paper>
      <Typography variant="h6" my={2}>
        Recent changes
      </Typography>
      {audit.error && <Failure message={audit.error} retry={audit.reload} />}
      {audit.data?.map((a) => (
        <Paper
          variant="outlined"
          key={a._id}
          sx={{ p: 2, overflowWrap: "anywhere" }}
        >
          {a.action} · {a.status}
          <Typography variant="body2">
            {new Date(a.at).toLocaleString()} · Account {a.actor}
          </Typography>
        </Paper>
      ))}
    </>
  );
}
