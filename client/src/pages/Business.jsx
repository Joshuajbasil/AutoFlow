import { useState, useEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  Stack,
  Box,
  Typography,
  Paper,
  Button,
  Alert,
  Divider,
  TextField,
  Stepper,
  Step,
  StepLabel,
} from "@mui/material";
import { useApi } from "../hooks/useApi";
import { api, errorMessage } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { Failure, Loading, PageTitle } from "../components/Common";
import ServiceForm, { money } from "../components/ServiceForm";
const date = (v) => new Date(v).toLocaleString();
const row = (name, value, key = name) => (
  <Stack key={key} direction="row" justifyContent="space-between" gap={2}>
    <Typography variant="body2">{name}</Typography>
    <strong>{value}</strong>
  </Stack>
);
function panel(name, body, key = name) {
  return (
    <Paper
      key={key}
      variant="outlined"
      sx={{ p: 2.5, overflowWrap: "anywhere" }}
    >
      <Stack gap={1.6}>
        <Typography variant="h6">{name}</Typography>
        {body}
      </Stack>
    </Paper>
  );
}
function totals(b) {
  return (
    <>
      {b.lines.map((l) =>
        row(
          l.label + " · " + l.qty + " × " + money(l.unit),
          money(l.total),
          l._id,
        ),
      )}
      <Divider />
      {row("Subtotal", money(b.subtotal))}
      {row("Discount", money(b.discount))}
      {row("Tax " + b.bps / 100 + "%", money(b.tax))}
      {row("Total", money(b.total))}
    </>
  );
}
const catalog = [
  ["name", "Part name"],
  ["sku", "SKU"],
  ["category", "Category"],
  ["supplier", "Supplier"],
  ["cost", "Unit cost ($)"],
  ["price", "Selling price ($)"],
  ["low", "Warn at quantity"],
];
const labor = [["hours", "Labor hours"]];
export default function Business() {
  const { user } = useAuth(),
    { id } = useParams(),
    { pathname, search } = useLocation();
  const [page, setPage] = useState(1),
    [query, filter] = useState(""),
    [action, open] = useState(null),
    [notice, set] = useState("");
  const path = pathname === "/inventory" ? "/parts" : pathname;
  const { data, error, reload } = useApi(path + "?page=" + page);
  const admin = user.role === "admin",
    customer = user.role === "customer";
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden && !action) reload();
    }, 30000);
    return () => clearInterval(timer);
  }, [reload, action]);
  if (error) return <Failure message={error} retry={reload} />;
  if (!data) return <Loading />;
  const button = (title, url, extra = {}) => (
    <Button
      variant="outlined"
      onClick={() => open({ title, path: url, ...extra })}
    >
      {title}
    </Button>
  );
  const pages = (rows) => (
    <Stack direction="row" gap={1}>
      <Button disabled={page === 1} onClick={() => setPage(page - 1)}>
        Previous
      </Button>
      <Button disabled={rows.length < 30} onClick={() => setPage(page + 1)}>
        Next
      </Button>
    </Stack>
  );
  const heading = (title, description, action) => (
    <PageTitle eyebrow="Workshop" {...{ title, description, action }} />
  );
  const empty = (
    <Typography color="text.secondary">No records on this page.</Typography>
  );
  function content() {
    if (path === "/parts") {
      const { parts, movements } = data;
      const low = parts.filter((p) => p.quantity <= p.low);
      return (
        <>
          {heading(
            "Inventory",
            parts.length +
              " products · " +
              parts.reduce((a, p) => a + p.quantity, 0) +
              " units · " +
              money(parts.reduce((a, p) => a + p.cost * p.quantity, 0)) +
              " at cost",
            button("Add part", path, {
              fields: [...catalog, ["quantity", "Opening quantity"]],
            }),
          )}
          {!!low.length && (
            <Alert severity="warning">
              Low stock · {low.map((p) => p.sku).join(", ")}
            </Alert>
          )}
          <TextField
            label="Search parts, SKU, category or supplier"
            value={query}
            onChange={(e) => filter(e.target.value)}
          />
          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns:
                "repeat(auto-fit,minmax(min(100%,280px),1fr))",
            }}
          >
            {parts
              .filter((p) =>
                [p.name, p.category, p.sku, p.supplier]
                  .join(" ")
                  .toLowerCase()
                  .includes(query.toLowerCase()),
              )
              .map((p) =>
                panel(
                  p.name,
                  <>
                    <Typography>
                      {p.sku} · {p.category} · {p.supplier}
                    </Typography>
                    {row("Cost / sale", money(p.cost) + " / " + money(p.price))}
                    {row("On hand", p.quantity)}
                    {button("Adjust stock", path + "/" + p._id + "/adjust", {
                      fields: [
                        ["delta", "Change (+ or − units)"],
                        ["reason", "Reason"],
                      ],
                    })}
                    {button("Edit part", path + "/" + p._id + "/edit", {
                      initial: p,
                      fields: catalog,
                    })}
                  </>,
                  p._id,
                ),
              )}
          </Box>
          {panel(
            "Stock history",
            <>
              {!movements.length && empty}
              {movements.map((m) =>
                row(
                  date(m.createdAt) +
                    " · " +
                    parts.find((p) => p._id === m.part)?.sku +
                    " · " +
                    m.reason,
                  m.delta,
                  m._id,
                ),
              )}
              {pages(movements)}
            </>,
          )}
        </>
      );
    }
    if (path === "/notifications")
      return (
        <>
          {heading("Notifications", data.unread + " unread")}
          {!data.rows.length && empty}
          {data.rows.map((n) =>
            panel(
              n.message,
              <>
                {date(n.createdAt)}
                <Stack direction="row">
                  <Button component={Link} to={n.path}>
                    View
                  </Button>
                  {!n.readAt && (
                    <Button
                      onClick={async () => {
                        try {
                          await api.patch(path + "/" + n._id, {});
                          reload();
                        } catch (e) {
                          set(errorMessage(e));
                        }
                      }}
                    >
                      Mark read
                    </Button>
                  )}
                </Stack>
              </>,
              n._id,
            ),
          )}
          {pages(data.rows)}
        </>
      );
    if (path === "/invoices")
      return (
        <>
          {heading(
            "Invoices",
            "Open an order to view itemized charges and payment history.",
          )}
          {!data.length && empty}
          {data.map((b) =>
            panel(
              b.vehicle + " · " + b.status,
              <>
                {b.number + " · " + b.billedTo}
                {row("Due " + b.due, money(b.balance))}
                <Button component={Link} to={"/repairs/" + b.repair}>
                  Open order
                </Button>
              </>,
              b._id,
            ),
          )}
          {pages(data)}
        </>
      );
    const {
      job: j,
      car,
      estimates,
      notes,
      reports,
      invoice: b,
      payments,
      today,
      stripe,
    } = data;
    const stage =
      j.status === "Completed" ? "Completed" : j.stage || "Checked in";
    const report = reports[0],
      latest = estimates[0];
    const act = (label, route, extra) =>
      button(label, "/repairs/" + id + "/" + route, extra);
    const transitions = {
      "Checked in": "Begin diagnosis",
      "Estimate approved": "Start repair",
      "Repair in progress": "Start quality inspection",
      "Quality inspection": "Mark ready for pickup",
      "Estimate rejected": admin ? "Return without repairs" : null,
    };
    const steps = [
      "Checked in",
      "Awaiting diagnosis",
      "Diagnosis completed",
      "Awaiting customer approval",
      "Repair in progress",
      "Quality inspection",
      "Ready for pickup",
      "Completed",
    ];
    const timeline =
      latest?.status === "Rejected" &&
      ["Ready for pickup", "Completed"].includes(stage)
        ? [...steps.slice(0, 4), "Estimate rejected", ...steps.slice(-2)]
        : steps;
    const initial = latest
      ? {
          labor: latest.lines[0].label,
          hours: latest.lines[0].qty,
          rate: latest.lines[0].unit,
          bps: latest.bps,
          discount: latest.discount,
        }
      : {
          labor: report?.recommendation?.slice(0, 120),
          hours: report?.hours,
          discount: 0,
          bps: data.defaults.taxBps,
          rate: data.defaults.laborRate,
        };
    return (
      <>
        {heading(
          car.make + " " + car.model + " · " + car.plate,
          j.issue,
          <Button component={Link} to={"/vehicles/" + car._id}>
            Vehicle history
          </Button>,
        )}
        {panel(
          stage,
          <>
            <Typography>Estimated completion · {j.due}</Typography>
            <Stepper
              orientation="vertical"
              activeStep={
                stage === "Completed"
                  ? timeline.length
                  : ["Estimate approved", "Estimate rejected"].includes(stage)
                    ? 3
                    : timeline.indexOf(stage)
              }
            >
              {timeline.map((s) => (
                <Step key={s}>
                  <StepLabel>{s}</StepLabel>
                </Step>
              ))}
            </Stepper>
            {j.history?.map((h) => (
              <Typography key={h._id} variant="caption">
                {date(h.at)} · {h.stage}
              </Typography>
            ))}
            {j.pickup?.name && (
              <Alert severity="success">
                Collected by {j.pickup.name} · {date(j.pickup.at)}
              </Alert>
            )}
            {!customer &&
              stage === "Quality inspection" &&
              act("Return for rework", "rework", {
                fields: [["text", "Inspection findings (staff only)"]],
              })}
            {!customer &&
              transitions[stage] &&
              act(transitions[stage], "advance", {
                payload: { stage },
                message:
                  stage === "Estimate approved"
                    ? "Starting work deducts the approved parts from inventory."
                    : "Confirm this status change.",
              })}
            {!customer &&
              stage === "Awaiting diagnosis" &&
              act("Record diagnosis", "diagnose", {
                fields: [
                  ["findings", "Diagnostic findings"],
                  ["recommendation", "Recommended work"],
                  ...labor,
                ],
                items: [],
              })}
            {admin &&
              [
                "Diagnosis completed",
                "Awaiting customer approval",
                "Estimate rejected",
              ].includes(stage) &&
              act(
                latest ? "Send revised estimate" : "Send estimate",
                "estimate",
                {
                  initial,
                  fields: [
                    ["labor", "Labor description"],
                    ...labor,
                    ["rate", "Rate per hour ($)"],
                    ["discount", "Discount ($)"],
                    ["bps", "Tax (%)"],
                  ],
                  items: latest ? latest.lines.slice(1) : report?.parts || [],
                  message:
                    "Sending replaces any pending version. Parts use current catalog prices.",
                },
              )}
            {admin &&
              stage === "Ready for pickup" &&
              !b &&
              latest?.status === "Approved" &&
              act("Generate draft invoice", "draft", {
                fields: [["due", "Payment due"]],
                initial: {
                  due: new Date(
                    Date.parse(today) + 86400000 * data.defaults.terms,
                  )
                    .toISOString()
                    .slice(0, 10),
                },
              })}
            {admin &&
              stage === "Ready for pickup" &&
              (b?.status === "Paid" || latest?.status === "Rejected") &&
              act("Confirm pickup", "pickup", {
                fields: [["name", "Collected by"]],
                message: "This closes the repair and releases the vehicle.",
              })}
          </>,
        )}
        {reports.map((r) =>
          panel(
            "Diagnostic findings",
            <>
              {r.findings}
              <strong>Recommended work</strong>
              {r.recommendation} · {r.hours} labor hours
              {r.parts.map((p) => row(p.name, p.qty, p._id))}
            </>,
            r._id,
          ),
        )}
        {!!data.approvedParts.length &&
          panel(
            "Approved parts",
            data.approvedParts.map((p) => row(p.label, p.qty, p._id)),
          )}
        {!customer &&
          panel(
            "Internal notes",
            <>
              {stage !== "Completed" &&
                act("Add note", "note", { fields: [["text", "Staff only"]] })}
              {notes.map((n) => (
                <Typography key={n._id}>
                  {n.author?.name} · {date(n.createdAt)} — {n.text}
                </Typography>
              ))}
            </>,
          )}

        {estimates.map((q, i) =>
          panel(
            "Estimate v" +
              q.version +
              " · " +
              (i && q.status === "Pending" ? "Superseded" : q.status),
            <>
              {totals(q)}
              {q.decidedAt && date(q.decidedAt)}
              {customer && i === 0 && q.status === "Pending" && (
                <>
                  {[true, false].map((approve) => (
                    <Box key={String(approve)}>
                      {act(
                        approve ? "Approve estimate" : "Reject estimate",
                        "decide",
                        {
                          payload: { estimate: q._id, approve },
                          message:
                            "Version " + q.version + " · " + money(q.total),
                        },
                      )}
                    </Box>
                  ))}
                </>
              )}
            </>,
            q._id,
          ),
        )}
        {b &&
          panel(
            "Invoice · " + b.status,
            <>
              {b.number} · Due {b.due}
              {totals(b)}
              {row("Paid", money(b.paid))}
              {row("Outstanding", money(b.balance))}
              {payments.map((p) =>
                row(
                  date(p.createdAt) + " · " + p.method,
                  money(p.amount),
                  p._id,
                ),
              )}
              <Button href={"/api/invoices/" + b._id + "/pdf"} target="_blank">
                Open printable PDF
              </Button>
              <Button href={"/api/invoices/" + b._id + "/pdf?download=1"}>
                Download invoice
              </Button>
              {admin &&
                !b.sent &&
                act("Send invoice", "send", {
                  message: "Make this invoice visible to the customer?",
                })}
              {admin &&
                b.sent &&
                b.balance > 0 &&
                !b.pending &&
                button("Record payment", "/invoices/" + b._id + "/payments", {
                  payload: { key: crypto.randomUUID() },
                  fields: [
                    ["amount", "Received ($)"],
                    ["method", "Method", ["Cash", "Check", "Bank transfer"]],
                  ],
                  initial: { amount: b.balance },
                  message: "Record funds already received outside AutoFlow.",
                })}
              {admin && b.pending && (
                <Button
                  onClick={async () => {
                    try {
                      const r = await api.post(
                        "/invoices/" + b._id + "/reconcile",
                        {},
                      );
                      set(r.data.message);
                      reload();
                    } catch (e) {
                      set(errorMessage(e));
                    }
                  }}
                >
                  Check Stripe status
                </Button>
              )}
              {b.pending && (
                <Alert severity="info">
                  Stripe checkout pending. Payment updates after verification or
                  checkout expiration.
                </Alert>
              )}
              {customer &&
                b.balance > 0 &&
                (stripe ? (
                  button(
                    "Pay balance with Stripe (test)",
                    "/invoices/" + b._id + "/checkout",
                    {
                      message:
                        money(b.balance) +
                        " · Continue to Stripe test checkout?",
                    },
                  )
                ) : (
                  <Alert severity="info">
                    Online payments are unavailable. Contact the shop to pay in
                    person.
                  </Alert>
                ))}
              {search && b.balance > 0 && (
                <Button onClick={reload}>Refresh payment status</Button>
              )}
            </>,
          )}
      </>
    );
  }
  return (
    <Stack gap={2}>
      {notice && <Alert onClose={() => set("")}>{notice}</Alert>}
      {content()}
      {action && (
        <ServiceForm
          action={action}
          parts={data.parts}
          close={() => open(null)}
          done={() => {
            open(null);
            set("Saved successfully.");
            reload();
          }}
        />
      )}
    </Stack>
  );
}
