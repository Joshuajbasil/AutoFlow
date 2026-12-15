import { useState } from "react";
import {
  Paper,
  Stack,
  TextField,
  Box,
  Button,
  Typography,
  Alert,
} from "@mui/material";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { Link } from "react-router-dom";
import { useApi } from "../hooks/useApi";
import { PageTitle, Loading, Failure } from "../components/Common";
import { money } from "../components/ServiceForm";
const palette = [
  "#2865ef",
  "#10967e",
  "#ec9336",
  "#7458d9",
  "#db5588",
  "#38a4dc",
];
const sum = (rows, key = "value") => rows.reduce((n, r) => n + r[key], 0);
function download(series) {
  const escape = (v) =>
    typeof v === "number"
      ? v
      : '"' +
        String(v)
          .replace(/^(?=\s*[=+@-])/, "'")
          .replaceAll('"', '""') +
        '"';
  const content = [
    ["Report", "Date or category", "Value", "Unit"],
    ...series.flatMap(([title, rows, key, usd]) =>
      rows.map((r) => [
        title,
        r.name,
        usd ? r[key] / 100 : r[key],
        usd ? "USD" : "count",
      ]),
    ),
  ]
    .map((row) => row.map(escape).join(","))
    .join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([content], { type: "text/csv;charset=utf-8" }),
  );
  a.download = "autoflow-reports.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function Chart({ entry }) {
  const [title, rows, key, usd, type] = entry;
  const horizontal = type === "horizontal";
  const points = type==='pie'&&rows.length>6?[...rows.slice(0,5),{name:'Other',value:sum(rows.slice(5))}]:rows.slice(0,horizontal?10:366);
  const Graph =
    type === "line" ? LineChart : type === "area" ? AreaChart : BarChart;
  const format = (v) => (usd ? money(v) : v);
  const tooltip = (
    <Tooltip
      formatter={(n) => [format(n), title]}
      contentStyle={{ borderRadius: 10 }}
    />
  );
  return (
    <Paper variant="outlined" sx={{ p: 2.5, minWidth: 0 }}>
      <Typography fontWeight={700}>{title}</Typography>
      <Typography variant="h5" mb={2}>
        {format(sum(rows, key))}
      </Typography>
      {!points.some((r) => r[key]) ? (
        <Typography color="text.secondary" py={4}>
          No activity recorded
        </Typography>
      ) : (
        <ResponsiveContainer
          width="100%"
          height={horizontal ? Math.max(220, points.length * 36) : 220}
        >
          {type === "pie" ? (
            <PieChart>
              <Pie
                isAnimationActive={false}
                data={points}
                dataKey={key}
                innerRadius="48%"
                outerRadius="80%"
              >
                {points.map((r, i) => (
                  <Cell key={i} fill={palette[i]} />
                ))}
              </Pie>
              <Legend />
              {tooltip}
            </PieChart>
          ) : (
            <Graph
              data={points}
              layout={horizontal ? "vertical" : "horizontal"}
              margin={{ right: 16, left: 6 }}
            >
              <CartesianGrid strokeDasharray="3 5" stroke="#dce4f1" />
              <XAxis
                allowDecimals={!!usd}
                type={horizontal ? "number" : "category"}
                dataKey={horizontal ? undefined : "name"}
                tickFormatter={(v) =>
                  horizontal
                    ? format(v)
                    : String(v).length === 7
                      ? String(v)
                      : String(v).slice(5)
                }
                fontSize={11}
                minTickGap={30}
              />
              <YAxis
                allowDecimals={!!usd}
                type={horizontal ? "category" : "number"}
                dataKey={horizontal ? "name" : undefined}
                width={horizontal ? 95 : 67}
                fontSize={11}
                tickFormatter={(v) =>
                  horizontal ? String(v).slice(0, 14) : format(v)
                }
              />
              {tooltip}
              {type === "line" ? (
                <Line
                  isAnimationActive={false}
                  dataKey={key}
                  stroke={palette[0]}
                  strokeWidth={3}
                  dot={points.length < 12}
                />
              ) : type === "area" ? (
                <Area dot={points.length===1}
                  isAnimationActive={false}
                  dataKey={key}
                  stroke={palette[1]}
                  fill="#d1f4e8"
                />
              ) : (
                <Bar
                  isAnimationActive={false}
                  maxBarSize={60}
                  dataKey={key}
                  fill={palette[0]}
                  radius={4}
                />
              )}
            </Graph>
          )}
        </ResponsiveContainer>
      )}
      {type!=="pie"&&points.length < rows.length && (
        <Typography variant="caption">
          Top {points.length} shown · CSV includes all
        </Typography>
      )}
    </Paper>
  );
}
export default function Reports() {
  const [range, set] = useState("");
  const { data: d, error, loading, reload } = useApi("/reports" + range);
  if (!d)
    return error ? <Failure message={error} retry={reload} /> : <Loading />;
  const monthly = {};
  for (const day of d.daily) {
    const k = day.name.slice(0, 7);
    monthly[k] = (monthly[k] || 0) + day.appointments;
  }
  const series = [
    ["Revenue collected", d.daily, "revenue", true, "line"],
    ["Completed repairs", d.daily, "completed", false, "area"],
    [
      "Monthly visits",
      Object.entries(monthly).map(([name, value]) => ({ name, value })),
      "value",
      false,
      "bar",
    ],
    ["Service mix", d.services, "value", false, "pie"],
    ["Orders by technician", d.workload, "value", false, "horizontal"],
    ["Visits by customer", d.customers, "value", false, "horizontal"],
    ["Inventory at cost · current", d.inventory, "value", true, "horizontal"],
    ["Parts margin before discounts", d.profit, "value", true, "horizontal"],
    ["Outstanding balances", d.outstanding, "value", true, "horizontal"],
  ];
  return (
    <>
      <PageTitle
        eyebrow="Business performance"
        title="Reports"
        description="Workshop dates · USD · Defaults to the last 30 days"
        action={
          <Button
            variant="contained"
            disabled={loading || !!error}
            onClick={() => download(series)}
          >
            Export CSV
          </Button>
        }
      />
      <Stack
        component="form"
        direction={{ xs: "column", sm: "row" }}
        gap={2}
        mb={3}
        onSubmit={(e) => {
          e.preventDefault();
          set("?" + new URLSearchParams(new FormData(e.currentTarget)));
        }}
      >
        {["start", "end"].map((k) => (
          <TextField
            type="date"
            key={k}
            label={k === "start" ? "From" : "Through"}
            required
            name={k}
            defaultValue={d[k]}
          />
        ))}
        <Button type="submit" variant="outlined" disabled={loading}>
          Apply
        </Button>
      </Stack>
      {error ? (
        <Failure message={error} />
      ) : loading ? (
        <Loading />
      ) : (
        <>
          {d.estimated && (
            <Alert severity="info">
              Earlier stock entries use current cost to estimate margin.
            </Alert>
          )}
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: {
                xs: "minmax(0,1fr)",
                lg: "repeat(2,minmax(0,1fr))",
              },
              gap: 2,
            }}
          >
            {series.map((entry) => (
              <Chart entry={entry} key={entry[0]} />
            ))}
          </Box>
          {d.outstanding.map((b) => (
            <Button key={b.name} component={Link} to={"/repairs/" + b.repair}>
              {b.name} · {money(b.value)}
            </Button>
          ))}
          <Typography variant="body2" color="text.secondary" mt={2}>
            Revenue follows payment dates. Balances and parts margins use
            invoices created in the period. Workload counts new orders by
            current assignee. Visits exclude cancellations and rejections.
          </Typography>
        </>
      )}
    </>
  );
}
