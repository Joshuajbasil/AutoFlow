import {Highlights} from '../components/Tools'
import { useState, useEffect } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import {
  Box,
  Paper,
  Stack,
  Button,
  Typography,
  Chip,
  Alert,
  TextField,
  MenuItem,
} from "@mui/material";
import { useAuth } from "../context/AuthContext";
import { api, errorMessage } from "../services/api";
import { PageTitle, Failure, Loading } from "../components/Common";
import IntakeDialog from "../components/IntakeDialog";
import Calendar, { time } from "../components/Calendar";

function useRecords() {
  const [revision, refresh] = useState(0);
  const [state, set] = useState({});
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      let page = 1,
        all;
      do {
        const { data } = await api.get("/operations?page=" + page++, {
          signal: controller.signal,
        });
        if (!all) all = data;
        else
          for (const key of [
            "vehicles",
            "people",
            "profiles",
            "appointments",
            "repairs",
          ])
            all[key].push(...data[key]);
        if (!data.more) break;
      } while (true);
      if (!controller.signal.aborted) set({ data: all });
    }
    load().catch((e) => {
      if (!controller.signal.aborted) set({ error: errorMessage(e) });
    });
    const reload = () => refresh((n) => n + 1);
    window.addEventListener("focus", reload);
    return () => {
      controller.abort();
      window.removeEventListener("focus", reload);
    };
  }, [revision]);
  return { ...state, reload: () => refresh((n) => n + 1) };
}
export default function Workspace() {
  const { data, error, reload } = useRecords();
  const { pathname } = useLocation();
  if (error) return <Failure message={error} retry={reload} />;
  if (!data) return <Loading />;
  return <Records key={pathname} {...data} reload={reload} />;
}
function Records({
  shop,
  vehicles: cars,
  appointments,
  repairs,
  people,
  profiles,
  reload,
}) {
  const { user, workshop } = useAuth();
  const admin = user.role === "admin",
    tech = user.role === "technician";
  const page = useLocation().pathname.split("/")[1];
  const { id } = useParams();
  const [dialog, open] = useState(null),
    [success, notify] = useState("");
  const [search, find] = useState(""),
    [filter, setFilter] = useState("All"),
    [sort, order] = useState("Name A–Z");
  const customers = people
    .filter((u) => u.role === "customer")
    .map((u) => ({
      ...u,
      address: profiles.find((p) => p.user === u._id)?.address || "",
    }));
  const team = people.filter((u) => u.role === "technician");
  const owner = (id) => customers.find((c) => c._id === id)?.name;
  const carName = (id) => {
    const c = cars.find((c) => c._id === id);
    return c
      ? c.year + " " + c.make + " " + c.model + " · " + c.plate
      : "Vehicle";
  };
  const visits = [...appointments].sort(
    (a, b) => a.day.localeCompare(b.day) || a.hour - b.hour,
  );
  const pending = (a) => ["Confirmed", "Requested"].includes(a.status);
  const active = repairs.filter((r) => r.status !== "Completed");
  const upcoming = visits.filter((a) => pending(a) && a.day >= shop.today);
  const button = (label, fn, variant = "text") => (
    <Button size="small" variant={variant} onClick={fn}>
      {label}
    </Button>
  );
  const action = (label, config, variant) =>
    button(label, () => open(config), variant);
  const addCar = (customer) =>
    action(
      "Add vehicle",
      {
        title: "Register vehicle",
        kind: "vehicle",
        path: "/vehicles",
        row: { customer },
      },
      "contained",
    );
  const book = (day, vehicle) =>
    open({
      title: "Request appointment",
      kind: "booking",
      path: "/appointments",
      row: { day, vehicle },
    });
  const request = (vehicle) =>
    button("Request appointment", () => book(shop.today, vehicle), "contained");
  const walk = action(
    "Walk-in check-in",
    { title: "Check in a walk-in", kind: "job", path: "/repairs" },
    "contained",
  );
  const section = (label, content) => (
    <Box mb={3}>
      <Typography variant="h6" fontSize={17} mb={1.5}>
        {label}
      </Typography>
      {content}
    </Box>
  );
  const list = (rows, fn, empty = "No records yet.") => (
    <Stack gap={1}>
      {rows.length ? (
        rows.map(fn)
      ) : (
        <Paper variant="outlined" sx={{ p: 3, color: "text.secondary" }}>
          {empty}
        </Paper>
      )}
    </Stack>
  );
  const card = (key, title, detail, status, actions, to) => (
    <Paper
      variant="outlined"
      key={key}
      sx={{ p: 2.25, overflowWrap: "anywhere" }}
    >
      <Stack
        direction={{ xs: "column", md: "row" }}
        gap={1}
        alignItems={{ md: "center" }}
      >
        <Box flex={1}>
          <Typography
            component={to ? Link : "div"}
            to={to}
            sx={{
              color: to ? "primary.main" : "text.primary",
              fontWeight: 700,
              textDecoration: "none",
            }}
          >
            {title}
          </Typography>
          <Typography color="text.secondary" variant="body2" mt={0.5}>
            {detail}
          </Typography>
        </Box>
        <Stack direction="row" alignItems="center" flexWrap="wrap" gap={0.5}>
          {status && (
            <Chip
              size="small"
              color={
                ["Confirmed", "Active", "Completed"].includes(status)
                  ? "success"
                  : status === "Requested"
                    ? "warning"
                    : "default"
              }
              label={status}
            />
          )}
          {actions}
        </Stack>
      </Stack>
    </Paper>
  );
  const carRow = (c) =>
    card(
      c._id,
      carName(c._id),
      [owner(c.customer), c.vin, c.mileage.toLocaleString() + " mi"]
        .filter(Boolean)
        .join(" · "),
      c.status,
      null,
      "/vehicles/" + c._id,
    );
  const jobRow = (r) =>
    card(
      r._id,
      carName(r.vehicle),
      [r.issue, r.technician?.name, "Due " + r.due].join(" · "),
      r.status === "Completed" ? r.status : r.stage || r.status,
      <>
        <Button variant="contained" component={Link} to={"/repairs/" + r._id}>
          Open order
        </Button>
        {admin && r.status !== "Completed" && (
          <>
            {action("Reassign / edit due date", {
              kind: "assign",
              title: "Update assignment",
              row: r,
              path: "/repairs/" + r._id,
              method: "patch",
            })}
          </>
        )}
      </>,
      "/vehicles/" + r.vehicle,
    );
  function visitRow(a) {
    const path = "/appointments/" + a._id;
    const decide = (label, status) =>
      action(label, {
        title: label + " appointment?",
        message: a.service + " · " + carName(a.vehicle),
        path,
        method: "patch",
        body: { status },
      });
    return card(
      a._id,
      a.day + " · " + time(a.hour) + " · " + a.service,
      [owner(a.customer), carName(a.vehicle)].filter(Boolean).join(" · "),
      a.status,
      pending(a) && (
        <>
          {admin && a.status === "Requested" && (
            <>
              {decide("Confirm", "Confirmed")}
              {decide("Reject", "Rejected")}
            </>
          )}
          {admin &&
            action("Reschedule", {
              title: "Reschedule visit",
              kind: "slot",
              row: a,
              method: "patch",
              path: path + "/slot",
            })}
          {admin &&
            a.status === "Confirmed" &&
            a.day <= shop.today &&
            action(
              "Check in",
              {
                kind: "job",
                title: "Check in " + carName(a.vehicle),
                path: "/repairs",
                row: {
                  vehicle: a.vehicle,
                  appointment: a._id,
                  issue: a.service,
                },
              },
              "contained",
            )}
          {decide("Cancel", "Cancelled")}
        </>
      ),
      "/vehicles/" + a.vehicle,
    );
  }
  const title = (name, description, action) => (
    <PageTitle
      eyebrow={workshop.name}
      title={name}
      description={description}
      action={action}
    />
  );
  function directory(rows, options, fn) {
    const results = rows.filter(
      (r) =>
        (filter === "All" ||
          filter ===
            ((r.status === "Completed" ? "Completed" : r.stage) ||
              r.status ||
              (r.active ? "Active" : "Inactive"))) &&
        [
          r.name,
          r.email,
          r.phone,
          r.address,
          r.make,
          r.model,
          r.year,
          r.plate,
          r.vin,
          r.issue,
          r.technician?.name,
          r.vehicle && carName(r.vehicle),
          owner(r.customer),
        ]
          .join(" ")
          .toLowerCase()
          .includes(search.toLowerCase().trim()),
    );
    const name = (r) => r.name || carName(r.vehicle || r._id);
    if (sort !== "Newest")
      results.sort(
        (a, b) =>
          name(a).localeCompare(name(b)) * (sort === "Name A–Z" ? 1 : -1),
      );
    return (
      <>
        <Stack direction={{ xs: "column", sm: "row" }} gap={2} mb={2}>
          <TextField
            label="Search"
            value={search}
            onChange={(e) => find(e.target.value)}
          />
          <TextField
            label="Status"
            select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            {["All", ...options].map((v) => (
              <MenuItem key={v} value={v}>
                {v}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            label="Sort"
            select
            value={sort}
            onChange={(e) => order(e.target.value)}
          >
            {["Name A–Z", "Name Z–A", "Newest"].map((v) => (
              <MenuItem key={v} value={v}>
                {v}
              </MenuItem>
            ))}
          </TextField>
        </Stack>
        {list(results, fn, "No matching records.")}
      </>
    );
  }

  function content() {
    if (id) {
      const customer = page === "customers",
        r = (customer ? customers : cars).find((i) => i._id === id);
      if (!r) return <Alert severity="info">Record unavailable.</Alert>;
      const matches = (item) => item[customer ? "customer" : "vehicle"] === id;
      return (
        <>
          <Button component={Link} to={"/" + page}>
            ← Back to {page}
          </Button>
          {title(
            customer ? r.name : carName(id),
            customer
              ? [r.email, r.phone, r.address].filter(Boolean).join(" · ")
              : [owner(r.customer), r.status, r.vin, r.mileage + " mi"]
                  .filter(Boolean)
                  .join(" · "),
            !tech &&
              action(
                "Edit details",
                {
                  title: "Edit details",
                  kind: customer ? "customer" : "vehicle",
                  row: r,
                  path: "/" + page + "/" + id,
                  method: "patch",
                },
                "outlined",
              ),
          )}
          <Box mb={3}>{customer ? addCar(id) : !tech && request(id)}</Box>
          {customer &&
            section("Registered vehicles", list(cars.filter(matches), carRow))}
          {!tech &&
            section(
              "Appointments",
              list(visits.filter(matches).reverse(), visitRow),
            )}
          {section("Service history", list(repairs.filter(matches), jobRow))}
        </>
      );
    }
    if (page === "customers")
      return (
        <>
          {title(
            "Customers",
            "Search by name, email, phone or address.",
            action(
              "Add customer",
              {
                title: "Create customer account",
                kind: "customer",
                path: "/customers",
              },
              "contained",
            ),
          )}
          {directory(customers, ["Active", "Inactive"], (c) =>
            card(
              c._id,
              c.name,
              [
                c.email,
                c.phone,
                cars.filter((v) => v.customer === c._id).length + " vehicles",
              ]
                .filter(Boolean)
                .join(" · "),
              c.active ? "Active" : "Inactive",
              null,
              "/customers/" + c._id,
            ),
          )}
        </>
      );
    if (page === "vehicles")
      return (
        <>
          {title(
            "Vehicles",
            "Open a vehicle to see its service history.",
            !tech && addCar(),
          )}
          {directory(cars, ["Off site", "Checked in"], carRow)}
        </>
      );
    if (page === "repairs")
      return (
        <>
          {title(
            tech ? "My jobs" : "Repair orders",
            "Select a vehicle for details and service history.",
            admin && walk,
          )}
          {directory(
            repairs,
            [
              ...new Set(
                repairs.map((r) =>
                  r.status === "Completed" ? r.status : r.stage || r.status,
                ),
              ),
            ],
            jobRow,
          )}
        </>
      );
    if (page === "calendar")
      return (
        <>
          {title(
            "Appointments",
            "Requests reserve a space until cancelled or rejected.",
            request(),
          )}
          {admin && (
            <Box mb={2}>
              {action("Hours & capacity", {
                title: "Daily workshop schedule",
                kind: "settings",
                row: shop,
                path: "/operations/settings",
                method: "patch",
              })}
            </Box>
          )}
          <Calendar
            shop={shop}
            items={visits}
            carName={carName}
            onBook={(day) => book(day)}
            render={(rows) => list(rows, visitRow, "No visits on this day.")}
          />
          <Box mt={4}>
            {section(
              "All open appointments",
              list(visits.filter(pending), visitRow),
            )}
          </Box>
        </>
      );
    const stats = [
      ...(!tech
        ? [
            [
              "Today’s visits",
              visits.filter(
                (a) =>
                  a.day === shop.today &&
                  !["Rejected", "Cancelled"].includes(a.status),
              ).length,
              "calendar",
            ],
            [
              "Requests",
              visits.filter((a) => a.status === "Requested").length,
              "calendar",
            ],
          ]
        : []),
      [
        "Checked-in vehicles",
        cars.filter((c) => c.status === "Checked in").length,
        "vehicles",
      ],
      ["Active repairs", active.length, "repairs"],
    ];
    const recent = [...visits, ...repairs, ...cars]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5);
    return (
      <>
        {title(
          tech ? "My workday" : admin ? "Workshop overview" : "My garage",
          shop.today + " · " + shop.timezone,
          admin ? walk : !tech && (cars.length ? request() : addCar()),
        )}
        <Highlights/>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: {
              xs: "repeat(2,1fr)",
              lg: "repeat(" + stats.length + ",1fr)",
            },
            gap: 2,
            mb: 3,
          }}
        >
          {stats.map(([label, n, path], i) => (
            <Paper
              key={label}
              component={Link}
              to={"/" + path}
              variant="outlined"
              sx={{
                p: 2.5,
                textDecoration: "none",
                bgcolor: i ? "white" : "#15243c",
                color: i ? "text.primary" : "white",
                "&:hover": { borderColor: "primary.main" },
              }}
            >
              <Typography variant="body2">{label}</Typography>
              <Typography variant="h4" mt={1}>
                {n}
              </Typography>
            </Paper>
          ))}
        </Box>
        {admin &&
          section(
            "Awaiting a decision",
            list(
              visits.filter((a) => a.status === "Requested"),
              visitRow,
              "No outstanding requests.",
            ),
          )}
        {!tech &&
          section(
            "Upcoming visits",
            list(upcoming.slice(0, 6), visitRow, "No upcoming appointments."),
          )}
        {section(
          tech ? "Assigned to me" : "Active repairs",
          list(active, jobRow, "No active repairs."),
        )}
        {admin &&
          section(
            "Technician workload",
            list(
              team.filter((t) => t.active),
              (t) =>
                card(
                  t._id,
                  t.name,
                  active.filter((j) => j.technician?._id === t._id).length +
                    " active jobs",
                ),
            ),
          )}
        {section(
          "Recent activity",
          list(recent, (r) =>
            card(
              r._id,
              r.service || r.issue || carName(r._id),
              new Date(r.updatedAt).toLocaleString("en-US", {
                timeZone: shop.timezone,
              }) +
                " · " +
                carName(r.vehicle || r._id),
              r.status,
              null,
              "/vehicles/" + (r.vehicle || r._id),
            ),
          ),
        )}
      </>
    );
  }
  return (
    <>
      {success && (
        <Alert severity="success" onClose={() => notify("")} sx={{ mb: 2 }}>
          {success}
        </Alert>
      )}
      {content()}
      {dialog && (
        <IntakeDialog
          {...{ dialog, shop, customers, team, cars, admin }}
          close={() => open(null)}
          saved={(message) => {
            open(null);
            notify(message);
            reload();
          }}
        />
      )}
    </>
  );
}
