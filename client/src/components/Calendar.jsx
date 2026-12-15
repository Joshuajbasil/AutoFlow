import { useState } from "react";
import {
  Button,
  ButtonGroup,
  Stack,
  Typography,
  Box,
  TextField,
} from "@mui/material";
export function offset(day, n) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
}
export const time = (h) => String(h).padStart(2, "0") + ":00";
export default function Calendar({ shop, items, carName, onBook, render }) {
  const [view, setView] = useState("Week"),
    [selected, select] = useState(shop.today);
  const month = selected.slice(0, 7) + "-01";
  const base = view === "Month" ? month : selected;
  const start =
    view === "Day" ? selected : offset(base, -new Date(base).getUTCDay());
  const count = { Day: 1, Week: 7, Month: 42 }[view];
  const days = Array.from({ length: count }, (_, i) => offset(start, i));
  function move(n) {
    const d = new Date(base);
    d.setUTCMonth(d.getUTCMonth() + n);
    select(
      view === "Month"
        ? d.toISOString().slice(0, 10)
        : offset(selected, n * count),
    );
  }
  return (
    <>
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1} mb={2}>
        <ButtonGroup>
          {["Day", "Week", "Month"].map((v) => (
            <Button
              key={v}
              variant={view === v ? "contained" : "outlined"}
              onClick={() => setView(v)}
            >
              {v}
            </Button>
          ))}
        </ButtonGroup>
        <Button onClick={() => move(-1)}>Previous</Button>
        <Button onClick={() => select(shop.today)}>Today</Button>
        <Button onClick={() => move(1)}>Next</Button>
        <TextField
          type="date"
          label="Go to date"
          sx={{ width: 180 }}
          value={selected}
          onChange={(e) => e.target.value && select(e.target.value)}
        />
      </Stack>
      <Typography variant="body2" color="text.secondary" mb={2}>
        {shop.timezone} · Daily {time(shop.opening)} – {time(shop.closing)} ·
        One-hour visits · {shop.capacity} per hour
      </Typography>
      {view !== "Day" && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: "repeat(7,minmax(0,1fr))",
            gap: 0.5,
            mb: 3,
          }}
        >
          {days.map((day) => {
            const visits = items.filter(
              (a) =>
                a.day === day && !["Cancelled", "Rejected"].includes(a.status),
            );
            return (
              <Box
                component="button"
                key={day}
                onClick={() => select(day)}
                sx={{
                  cursor: "pointer",
                  font: "inherit",
                  textAlign: "left",
                  p: { xs: 0.4, md: 1.3 },
                  minHeight: 84,
                  borderRadius: "8px",
                  border: "1px solid",
                  borderColor: day === selected ? "primary.main" : "divider",
                  bgcolor: day === selected ? "#eaf2ff" : "white",
                  color: day === shop.today ? "primary.main" : "text.primary",
                }}
              >
                <Typography variant="caption" display="block">
                  {new Date(day).toLocaleDateString("en-US", {
                    weekday: "short",
                    timeZone: "UTC",
                  })}
                </Typography>
                <strong>{day.slice(8)}</strong>
                <Typography
                  display={{ xs: "none", md: "block" }}
                  variant="caption"
                >
                  {day.slice(0, 7)}
                </Typography>
                {visits.length > 0 && (
                  <Typography color="primary" variant="caption" display="block">
                    {visits.length}{" "}
                    <Box
                      component="span"
                      display={{ xs: "none", sm: "inline" }}
                    >
                      visits
                    </Box>
                  </Typography>
                )}
                {visits.slice(0, view === "Week" ? 5 : 1).map((a) => (
                  <Typography
                    display={{ xs: "none", lg: "block" }}
                    key={a._id}
                    noWrap
                    variant="caption"
                  >
                    {time(a.hour)} {carName(a.vehicle)}
                  </Typography>
                ))}
              </Box>
            );
          })}
        </Box>
      )}
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        mb={2}
      >
        <Typography fontWeight={700}>{selected}</Typography>
        {selected >= shop.today && (
          <Button onClick={() => onBook(selected)}>+ Book this day</Button>
        )}
      </Stack>
      {render(items.filter((a) => a.day === selected))}
    </>
  );
}
