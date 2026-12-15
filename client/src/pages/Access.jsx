import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  Stack,
  Paper,
  Typography,
  TextField,
  Button,
  Alert,
} from "@mui/material";
import { api, errorMessage } from "../services/api";
export default function Access() {
  const { mode } = useParams();
  const [busy, wait] = useState(false),
    [message, set] = useState(null);
  const onboard = mode === "onboard",
    request = mode.startsWith("request");
  const title = {
    onboard: "Create a workshop",
    reset: "Set a new password",
    verify: "Verify email",
    "request-verify": "Send verification link",
    "request-reset": "Reset password",
  }[mode];
  async function submit(e) {
    e.preventDefault();
    const body = Object.fromEntries(new FormData(e.currentTarget));
    if (onboard)
      body.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    else if (!request) body.token = location.hash.slice(1);
    wait(true);
    try {
      const { data } = await api.post("/auth/" + mode, body);
      set({ type: "success", value: data.message });
    } catch (e) {
      set({ type: "error", value: errorMessage(e) });
    } finally {
      wait(false);
    }
  }
  return (
    <Paper variant="outlined" sx={{ maxWidth: 450, mx: "auto", my: 6, p: 4 }}>
      <Stack component="form" gap={3} onSubmit={submit}>
        <Typography variant="overline" color="primary">
          AutoFlow
        </Typography>
        <Typography variant="h5">{title || "Invalid link"}</Typography>
        {message && <Alert severity={message.type}>{message.value}</Alert>}
        {title && message?.type !== "success" && (
          <>
            {onboard && (
              <>
                <TextField required name="workshopName" label="Workshop name" />
                <TextField required name="name" label="Owner name" />
                <Typography variant="body2">
                  Time zone · {Intl.DateTimeFormat().resolvedOptions().timeZone}
                </Typography>
              </>
            )}
            {(request || onboard) && (
              <>
                <TextField
                  name="workshopSlug"
                  label="Workshop code"
                  required
                  helperText="Use letters, numbers and hyphens."
                />
                <TextField name="email" type="email" label="Email" required />
              </>
            )}
            {(onboard || mode === "reset") && (
              <TextField
                name="password"
                label="New password"
                type="password"
                required
                autoComplete="new-password"
                helperText="12 or more characters, up to 72 bytes"
              />
            )}
            <Button variant="contained" type="submit" disabled={busy}>
              {title}
            </Button>
          </>
        )}
        <Button component={Link} to="/login">
          Back to sign in
        </Button>
      </Stack>
    </Paper>
  );
}
