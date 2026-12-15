import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, expect, vi } from "vitest";
import IntakeDialog from "./components/IntakeDialog";
import { api } from "./services/api";
import Calendar from "./components/Calendar";
const shop = {
  opening: 8,
  closing: 17,
  timezone: "America/New_York",
  today: "2026-12-14",
};
const props = {
  shop,
  cars: [
    {
      _id: "car",
      make: "Ford",
      model: "Escape",
      plate: "ABC",
      status: "Off site",
    },
  ],
  customers: [],
  team: [{ _id: "t", active: true, name: "Jordan", email: "tech@example.org" }],
  admin: true,
  saved: vi.fn(),
};
it("submits selected vehicle and numeric slot from the booking form", async () => {
  const actor = userEvent.setup();
  const send = vi.spyOn(api, "post").mockResolvedValue({});
  render(
    <IntakeDialog
      {...props}
      dialog={{
        kind: "booking",
        path: "/appointments",
        title: "Request",
        row: { day: shop.today },
      }}
    />,
  );
  await actor.click(screen.getByRole("combobox", { name: /Vehicle/ }));
  await actor.click(screen.getByRole("option", { name: /Ford/ }));
  await actor.type(screen.getByLabelText(/Service type/), "Inspection");
  await actor.click(screen.getByRole("combobox", { name: /Start time/ }));
  await actor.click(screen.getByRole("option", { name: "09:00" }));
  await actor.click(screen.getByText("Save"));
  await waitFor(() =>
    expect(send).toHaveBeenCalledWith("/appointments", {
      day: shop.today,
      hour: 9,
      vehicle: "car",
      service: "Inspection",
    }),
  );
  send.mockRestore();
});
it("keeps the confirmed appointment and vehicle linked when assigning a job", async () => {
  const send = vi.spyOn(api, "post").mockResolvedValue({});
  const actor = userEvent.setup();
  render(
    <IntakeDialog
      {...props}
      dialog={{
        kind: "job",
        path: "/repairs",
        title: "Check in",
        row: {
          vehicle: "car",
          appointment: "a",
          issue: "Noise",
          due: shop.today,
        },
      }}
    />,
  );
  await actor.click(screen.getByRole("combobox"));
  await actor.click(screen.getByRole("option", { name: /Jordan/ }));
  await actor.click(screen.getByText("Save"));
  expect(send).toHaveBeenCalledWith("/repairs", {
    vehicle: "car",
    appointment: "a",
    issue: "Noise",
    technician: "t",
    due: shop.today,
  });
  send.mockRestore();
});
it("navigates across year boundaries in the calendar", async () => {
  const actor = userEvent.setup();
  render(<Calendar shop={shop} items={[]} render={() => null} />);
  await actor.click(screen.getByText("Month"));
  await actor.click(screen.getByText("Next"));
  expect(screen.getByLabelText("Go to date")).toHaveValue("2027-01-01");
});
