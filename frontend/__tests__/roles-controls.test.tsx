import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { RolesControls } from "@/components/roles-controls";
import { parseRolesParams } from "@/lib/roles";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

const seasons = [{ season: 2026, latest_round: 24 }, { season: 2025, latest_round: 24 }];

test("the stat and club selects write the URL (the club by its AFL Tables key)", () => {
  render(<RolesControls params={parseRolesParams({ season: "2026" })} seasons={seasons} season={2026} />);
  const stat = screen.getByLabelText("Stat");
  expect([...stat.querySelectorAll("option")].map((o) => o.textContent))
    .toEqual(["Fantasy points", "Defence vs position", "CBAs", "Kick-ins", "Ruck contests"]);
  expect(stat).toHaveValue("fantasy");
  fireEvent.change(stat, { target: { value: "kickins" } });
  expect(push).toHaveBeenCalledWith("/fantasy/data?season=2026&stat=kickins", { scroll: false });
  const club = screen.getByLabelText("Club");
  expect(screen.getByRole("option", { name: "Western Bulldogs" })).toBeInTheDocument();
  fireEvent.change(club, { target: { value: "Footscray" } });
  expect(push).toHaveBeenCalledWith("/fantasy/data?season=2026&team=Footscray", { scroll: false });
});

test("the Share | Count switch shows on every stat; fantasy points and kick-ins default to Count", () => {
  const { rerender } = render(<RolesControls params={parseRolesParams({})} seasons={seasons} season={2026} />);
  expect(screen.getByRole("link", { name: "Count" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "Share" })).toHaveAttribute("href", "/fantasy/data?show=share");
  rerender(<RolesControls params={parseRolesParams({ stat: "cba" })} seasons={seasons} season={2026} />);
  expect(screen.getByRole("link", { name: "Count" })).toHaveAttribute("href", "/fantasy/data?stat=cba&show=count");
  rerender(<RolesControls params={parseRolesParams({ stat: "kickins" })} seasons={seasons} season={2026} />);
  expect(screen.getByRole("link", { name: "Count" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "Share" })).toHaveAttribute("href", "/fantasy/data?stat=kickins&show=share");
});

test("defence vs position swaps the club select and search for Position and Season | Last 5", () => {
  const { rerender } = render(<RolesControls params={parseRolesParams({ stat: "dvp" })} seasons={seasons} season={2026} />);
  expect(screen.queryByLabelText("Club")).toBeNull();
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getByRole("link", { name: "vs average" })).toHaveAttribute("aria-current", "true");
  expect(screen.getByRole("link", { name: "Points" })).toHaveAttribute("href", "/fantasy/data?stat=dvp&show=count");
  expect(screen.getByRole("link", { name: "Last 5" })).toHaveAttribute("href", "/fantasy/data?stat=dvp&last=5");
  expect(screen.getByRole("link", { name: "RUC" })).toHaveAttribute("href", "/fantasy/data?stat=dvp&pos=RUC");
  rerender(<RolesControls params={parseRolesParams({ stat: "dvp", pos: "RUC" })} seasons={seasons} season={2026} />);
  expect(screen.getByRole("link", { name: "RUC" })).toHaveAttribute("aria-current", "true");
  expect(screen.queryByRole("link", { name: "Last 5" })).toBeNull();   // the grid has its own column
});
