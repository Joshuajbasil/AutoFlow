import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  TextField,
  Stack,
  Alert,
  IconButton,
  Typography,
  Paper,
  Chip,
} from "@mui/material";
import Search from "@mui/icons-material/Search";
import { api, errorMessage } from "../services/api";
import { useApi } from "../hooks/useApi";
import { money } from "./ServiceForm";
import { Loading, Failure } from "./Common";
export function SearchBox() {
  const [open, toggle] = useState(false),
    [q, set] = useState(""),
    [rows, show] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    const c = new AbortController();
    const timeout = setTimeout(
      () =>
        api
          .get("/search", { params: { q }, signal: c.signal })
          .then((r) => show(r.data))
          .catch((e) => {
            if (!c.signal.aborted) fail(errorMessage(e));
          }),
      250,
    );
    return () => {
      clearTimeout(timeout);
      c.abort();
    };
  }, [q, open]);
  return (
    <>
      <IconButton aria-label="Search workshop" onClick={() => toggle(true)}>
        <Search />
      </IconButton>
      <Dialog fullWidth open={open} onClose={() => toggle(false)}>
        <DialogTitle>Search workshop</DialogTitle>
        <DialogContent>
          <Stack gap={1} pt={1}>
            <TextField
              autoFocus
              label="Search records"
              value={q}
              onChange={(e) => {
                set(e.target.value);
                show(null);
                fail("");
              }}
              helperText="Enter at least two characters."
            />
            {error && <Alert severity="error">{error}</Alert>}
            {rows?.length === 0 && "No matches"}
            {rows?.map((r) => (
              <Button
                sx={{ overflowWrap: "anywhere" }}
                key={r.path + r.label}
                component={Link}
                to={r.path}
                onClick={() => toggle(false)}
              >
                {r.label}
              </Button>
            ))}
            <Button onClick={() => toggle(false)}>Close</Button>
          </Stack>
        </DialogContent>
      </Dialog>
    </>
  );
}
export function Preferences() {
  const { data, reload } = useApi("/overview");
  const [error, set] = useState("");
  if (!data) return null;
  return (
    <Stack direction="row" flexWrap="wrap" mb={2}>
      <Button
        onClick={async () => {
          try {
            await api.patch("/preferences", { alerts: !data.alerts });
            reload();
          } catch (e) {
            set(errorMessage(e));
          }
        }}
      >
        {data.alerts ? "Mute in-app updates" : "Enable in-app updates"}
      </Button>
      {data.verified ? (
        <Chip label="Email verified" />
      ) : (
        <Button component={Link} to="/access/request-verify">
          Verify email
        </Button>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Stack>
  );
}
export function Highlights() {
  const { data: d, error, reload } = useApi("/overview");
  if (error) return <Failure message={error} retry={reload} />;
  if (!d) return <Loading />;
  return (
    <Paper
      variant="outlined"
      sx={{ mb: 2, p: 2, borderTop: "4px solid " + d.accent }}
    >
      <Stack direction="row" flexWrap="wrap" gap={1}>
        {d.settings && (
          <>
            <Button component={Link} to="/reports">
              {money(d.revenue)} received today
            </Button>
            <Button component={Link} to="/inventory">
              {d.low} low-stock items
            </Button>
          </>
        )}
        {d.bills && (
          <Button component={Link} to="/invoices">
            {money(d.bills.reduce((a, b) => a + b.total - b.paid, 0))}{" "}
            outstanding
          </Button>
        )}
        {d.completed != null && (
          <Chip label={d.completed + " completed jobs"} />
        )}
        <Button component={Link} to="/notifications">
          {d.unread} unread
        </Button>
      </Stack>
      {d.approvals?.map((j) => (
        <Button key={j._id} component={Link} to={"/repairs/" + j._id}>
          Approval pending · {j.issue}
        </Button>
      ))}
      {d.priorities?.map((j) => (
        <Box key={j._id}>
          <Button component={Link} to={"/repairs/" + j._id}>
            Due {j.due} · {j.stage} · {j.issue}
          </Button>
        </Box>
      ))}
    </Paper>
  );
}
