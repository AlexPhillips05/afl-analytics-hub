import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import { RolesControls } from "@/components/roles-controls";
import { parseRolesParams } from "@/lib/roles";

const push = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace }) }));

const seasons = [{ season: 2026, latest_round: 24 }, { season: 2025, latest_round: 24 }];

test("stat tabs are links; the club select writes the URL with the AFL Tables key", () => {
  render(<RolesControls params={parseRolesParams({ season: "2026" })} seasons={seasons} season={2026} />);
  expect(screen.getByRole("link", { name: "Kick-ins" })).toHaveAttribute("href", "/fantasy/data?season=2026&stat=kickins");
  expect(screen.getByRole("navigation", { name: "Stat" }).querySelectorAll("a").length).toBe(4);
  expect([...screen.getByRole("navigation", { name: "Stat" }).querySelectorAll("a")].map((a) => a.querySelector(".max-sm\\:sr-only")?.textContent))
    .toEqual(["Fantasy points", "CBAs", "Kick-ins", "Ruck contests"]);
  expect(screen.getByRole("link", { name: "Fantasy points" })).toHaveAttribute("aria-current", "page");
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

test("phones get short one-line stat labels; the links keep their full names", () => {
  render(<RolesControls params={parseRolesParams({})} seasons={seasons} season={2026} />);
  const rucks = screen.getByRole("link", { name: "Ruck contests" });
  expect(rucks.className).toMatch(/whitespace-nowrap/);
  expect(rucks.querySelector("[aria-hidden=true]")?.textContent).toBe("Rucks");
  expect(screen.getByRole("link", { name: "Fantasy points" }).querySelector("[aria-hidden=true]")?.textContent).toBe("Fantasy");
});
